import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { matchWinner, type MatchInput, type MatchSummary, type SetScore } from '@padel-elo/shared';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { recalculateGroup } from '../ratings/recalculate';

/** Margen para relojes desfasados: un partido no puede estar más adelante que esto. */
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;
const TX_OPTIONS = { timeout: 30_000 } as const;

const matchInclude = {
  participants: { include: { player: { select: { displayName: true } } } },
  venue: { select: { id: true, name: true } },
  ratingChanges: { where: { seasonId: null, kind: 'MATCH' }, select: { playerId: true, delta: true } },
} satisfies Prisma.MatchInclude;
type MatchRow = Prisma.MatchGetPayload<{ include: typeof matchInclude }>;

@Injectable()
export class MatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Últimos partidos del grupo, del más reciente al más viejo. Para la página siguiente se pasa
   * el último recibido: `before` (su fecha) y `beforeId` (desempate entre partidos a la misma hora).
   */
  async list(groupId: string, opts: { limit: number; before?: Date; beforeId?: string }): Promise<MatchSummary[]> {
    const { before, beforeId } = opts;
    const cursor = before
      ? beforeId
        ? { OR: [{ playedAt: { lt: before } }, { playedAt: before, id: { lt: beforeId } }] }
        : { playedAt: { lt: before } }
      : {};
    const rows = await this.prisma.match.findMany({
      where: { groupId, ...cursor },
      include: matchInclude,
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: opts.limit,
    });
    return rows.map(toSummary);
  }

  async create(groupId: string, userId: string, input: MatchInput): Promise<MatchSummary> {
    const id = await this.prisma.$transaction(async (tx) => {
      await this.validate(tx, groupId, input);
      const match = await tx.match.create({
        data: {
          groupId,
          venueId: input.venueId ?? null,
          playedAt: input.playedAt,
          format: input.format,
          sets: input.sets,
          winner: matchWinner(input.sets, input.format),
          createdById: userId,
          participants: { create: input.participants.map(participantData) },
        },
      });
      await recalculateGroup(tx, groupId);
      return match.id;
    }, TX_OPTIONS);
    this.notifications.matchLoaded(groupId, id, userId);
    return this.get(groupId, id);
  }

  /** Reemplaza el partido entero (jugadores, resultado, fecha). */
  async update(groupId: string, matchId: string, userId: string, input: MatchInput): Promise<MatchSummary> {
    await this.prisma.$transaction(async (tx) => {
      await this.findEditable(tx, groupId, matchId);
      await this.validate(tx, groupId, input);
      await tx.matchParticipant.deleteMany({ where: { matchId } });
      await tx.match.update({
        where: { id: matchId },
        data: {
          venueId: input.venueId ?? null,
          playedAt: input.playedAt,
          format: input.format,
          sets: input.sets,
          winner: matchWinner(input.sets, input.format),
          updatedById: userId,
          participants: { create: input.participants.map(participantData) },
        },
      });
      await recalculateGroup(tx, groupId);
    }, TX_OPTIONS);
    return this.get(groupId, matchId);
  }

  async remove(groupId: string, matchId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.findEditable(tx, groupId, matchId);
      await tx.match.delete({ where: { id: matchId } });
      await recalculateGroup(tx, groupId);
    }, TX_OPTIONS);
  }

  async get(groupId: string, matchId: string): Promise<MatchSummary> {
    const row = await this.prisma.match.findFirst({ where: { id: matchId, groupId }, include: matchInclude });
    if (!row) throw new NotFoundException('Partido no encontrado');
    return toSummary(row);
  }

  private async findEditable(tx: Prisma.TransactionClient, groupId: string, matchId: string) {
    const match = await tx.match.findFirst({ where: { id: matchId, groupId } });
    if (!match) throw new NotFoundException('Partido no encontrado');
    if (match.tournamentId) throw new ConflictException('Es un partido de torneo: se edita desde el cuadro del torneo');
    return match;
  }

  /** Reglas que necesitan la base: el esquema Zod ya validó la forma y el resultado. */
  private async validate(tx: Prisma.TransactionClient, groupId: string, input: MatchInput) {
    if (input.playedAt.getTime() > Date.now() + FUTURE_TOLERANCE_MS) {
      throw new BadRequestException('La fecha del partido está en el futuro');
    }
    const ids = input.participants.map((p) => p.playerId);
    const found = await tx.player.count({ where: { id: { in: ids }, groupId, active: true } });
    if (found !== ids.length) throw new BadRequestException('Algún jugador no existe en el grupo o está inactivo');
    if (input.venueId) {
      const venue = await tx.venue.count({ where: { id: input.venueId, groupId } });
      if (!venue) throw new BadRequestException('La cancha no existe en el grupo');
    }
  }
}

function participantData(p: MatchInput['participants'][number]) {
  return { playerId: p.playerId, team: p.team, side: p.side ?? null, doubleFaults: p.doubleFaults ?? null };
}

function toSummary(m: MatchRow): MatchSummary {
  const deltaBy = new Map(m.ratingChanges.map((c) => [c.playerId, c.delta]));
  const team = (t: 'A' | 'B') =>
    m.participants
      .filter((p) => p.team === t)
      .map((p) => ({
        playerId: p.playerId,
        displayName: p.player.displayName,
        delta: deltaBy.has(p.playerId) ? Math.round(deltaBy.get(p.playerId)!) : null,
      }));
  return {
    id: m.id,
    playedAt: m.playedAt.toISOString(),
    format: m.format as MatchSummary['format'],
    sets: m.sets as unknown as SetScore[],
    winner: m.winner as 'A' | 'B',
    teamA: team('A'),
    teamB: team('B'),
    seasonId: m.seasonId,
    tournamentId: m.tournamentId,
    venue: m.venue,
  };
}
