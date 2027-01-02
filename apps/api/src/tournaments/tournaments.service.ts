import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  firstRound,
  makePairs,
  matchWinner,
  parseEloConfig,
  roundCount,
  shuffle,
  type DrawInput,
  type MatchFormat,
  type SetScore,
  type SlotResultInput,
  type TournamentDetail,
  type TournamentInput,
  type TournamentStatus,
  type TournamentSummary,
} from '@padel-elo/shared';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { recalculateGroup } from '../ratings/recalculate';

type Tx = Prisma.TransactionClient;
const TX = { timeout: 60_000 } as const;

const summaryInclude = {
  _count: { select: { entries: true } },
  pairs: { include: { player1: { select: { displayName: true } }, player2: { select: { displayName: true } } } },
} satisfies Prisma.TournamentInclude;
type SummaryRow = Prisma.TournamentGetPayload<{ include: typeof summaryInclude }>;

function toSummary(t: SummaryRow): TournamentSummary {
  const champ = t.pairs.find((p) => p.id === t.championPairId);
  return {
    id: t.id,
    name: t.name,
    status: t.status as TournamentStatus,
    matchFormat: t.matchFormat as MatchFormat,
    bonusChampion: t.bonusChampion,
    bonusRunnerUp: t.bonusRunnerUp,
    entrantCount: t._count.entries,
    champions: champ ? [champ.player1.displayName, champ.player2.displayName] : null,
    createdAt: t.createdAt.toISOString(),
    finishedAt: t.finishedAt?.toISOString() ?? null,
  };
}

/**
 * Torneos relámpago: eliminación directa por parejas (ROLES.md §4).
 * Borrador → sorteo (parejas y cuadro) → resultados → final: campeones y subcampeones suman bonus.
 */
@Injectable()
export class TournamentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(groupId: string): Promise<TournamentSummary[]> {
    const rows = await this.prisma.tournament.findMany({ where: { groupId }, include: summaryInclude, orderBy: { createdAt: 'desc' } });
    return rows.map(toSummary);
  }

  async get(groupId: string, id: string): Promise<TournamentDetail> {
    const t = await this.prisma.tournament.findFirst({
      where: { id, groupId },
      include: {
        ...summaryInclude,
        entries: { include: { player: { select: { displayName: true } } } },
        slots: { include: { match: { select: { sets: true } } }, orderBy: [{ round: 'asc' }, { position: 'asc' }] },
      },
    });
    if (!t) throw new NotFoundException('Torneo no encontrado');
    const ratings = await this.ratings(this.prisma, groupId, t.entries.map((e) => e.playerId));
    const wildcard = t.wildcardPlayerId
      ? await this.prisma.player.findUnique({ where: { id: t.wildcardPlayerId }, select: { id: true, displayName: true } })
      : null;
    const rounds = t.pairs.length ? roundCount(t.pairs.length) : 0;
    const played = new Set(t.slots.filter((s) => s.matchId).map((s) => `${s.round}:${s.position}`));
    const open = t.status === 'IN_PROGRESS' || t.status === 'FINISHED';
    return {
      ...toSummary(t),
      pairingMode: (t.pairingMode as TournamentDetail['pairingMode']) ?? null,
      entries: t.entries
        .map((e) => ({ playerId: e.playerId, displayName: e.player.displayName, rating: Math.round(ratings.get(e.playerId)!) }))
        .sort((a, b) => b.rating - a.rating || a.displayName.localeCompare(b.displayName)),
      wildcard: wildcard ? { playerId: wildcard.id, displayName: wildcard.displayName } : null,
      pairs: [...t.pairs]
        .sort((a, b) => a.seed - b.seed)
        .map((p) => ({
          id: p.id,
          seed: p.seed,
          wildcard: p.wildcard,
          players: [
            { playerId: p.player1Id, displayName: p.player1.displayName },
            { playerId: p.player2Id, displayName: p.player2.displayName },
          ],
        })),
      rounds,
      slots: t.slots.map((s) => ({
        id: s.id,
        round: s.round,
        position: s.position,
        pairAId: s.pairAId,
        pairBId: s.pairBId,
        winnerPairId: s.winnerPairId,
        matchId: s.matchId,
        sets: (s.match?.sets as unknown as SetScore[]) ?? null,
        editable: open && !!s.pairBId && !played.has(`${s.round + 1}:${Math.floor(s.position / 2)}`),
      })),
      championPairId: t.championPairId,
      runnerUpPairId: t.runnerUpPairId,
    };
  }

  async create(groupId: string, userId: string, input: TournamentInput): Promise<TournamentDetail> {
    await this.assertPlayers(this.prisma, groupId, input.playerIds);
    const t = await this.prisma.tournament.create({
      data: {
        groupId,
        name: input.name,
        matchFormat: input.matchFormat,
        bonusChampion: input.bonusChampion,
        bonusRunnerUp: input.bonusRunnerUp,
        createdById: userId,
        entries: { create: input.playerIds.map((playerId) => ({ playerId })) },
      },
    });
    return this.get(groupId, t.id);
  }

  async update(groupId: string, id: string, input: TournamentInput): Promise<TournamentDetail> {
    await this.prisma.$transaction(async (tx) => {
      await this.draft(tx, groupId, id);
      await this.assertPlayers(tx, groupId, input.playerIds);
      await tx.tournamentEntry.deleteMany({ where: { tournamentId: id } });
      await tx.tournament.update({
        where: { id },
        data: {
          name: input.name,
          matchFormat: input.matchFormat,
          bonusChampion: input.bonusChampion,
          bonusRunnerUp: input.bonusRunnerUp,
          entries: { create: input.playerIds.map((playerId) => ({ playerId })) },
        },
      });
    }, TX);
    return this.get(groupId, id);
  }

  /** Solo en borrador: todavía no tiene partidos. */
  async remove(groupId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.draft(tx, groupId, id);
      await tx.tournament.delete({ where: { id } });
    }, TX);
  }

  async draw(groupId: string, id: string, userId: string, input: DrawInput, rand: () => number = Math.random): Promise<TournamentDetail> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${'tournament:' + id}))`;
      const t = await this.draft(tx, groupId, id);
      const entrants = (await tx.tournamentEntry.findMany({ where: { tournamentId: id } })).map((e) => e.playerId);
      const odd = entrants.length % 2 === 1;
      const wildcard = input.wildcardPlayerId ?? null;
      if (odd && !wildcard) throw new BadRequestException('Son impares: elegí un comodín para completar la última pareja');
      if (!odd && wildcard) throw new BadRequestException('Son pares: no hace falta comodín');
      if (wildcard) {
        if (entrants.includes(wildcard)) throw new BadRequestException('El comodín no puede estar inscripto');
        await this.assertPlayers(tx, groupId, [wildcard]);
      }
      const pool = wildcard ? [...entrants, wildcard] : entrants;
      const ratings = await this.ratings(tx, groupId, pool);
      const avg = (p: [string, string]) => (ratings.get(p[0])! + ratings.get(p[1])!) / 2;

      let pairs: [string, string][];
      if (input.pairingMode === 'MANUAL') {
        pairs = input.pairs ?? [];
        const used = pairs.flat();
        if (used.length !== pool.length || new Set(used).size !== used.length || !used.every((p) => pool.includes(p)))
          throw new BadRequestException('Cada jugador tiene que estar en exactamente una pareja');
      } else {
        pairs = makePairs(pool.map((p) => ({ id: p, rating: ratings.get(p)! })), input.pairingMode, rand);
      }
      // Cabezas de serie: por ELO promedio, salvo al azar.
      const seeded = input.pairingMode === 'RANDOM' ? shuffle(pairs, rand) : [...pairs].sort((a, b) => avg(b) - avg(a));

      const created = [];
      for (const [i, [p1, p2]] of seeded.entries()) {
        created.push(
          await tx.tournamentPair.create({
            data: { tournamentId: id, seed: i + 1, player1Id: p1, player2Id: p2, wildcard: p1 === wildcard || p2 === wildcard },
          }),
        );
      }
      for (const s of firstRound(created)) {
        await tx.tournamentSlot.create({
          data: { tournamentId: id, round: 1, position: s.position, pairAId: s.a.id, pairBId: s.b?.id ?? null, winnerPairId: s.b ? null : s.a.id },
        });
      }
      await tx.tournament.update({
        where: { id: t.id },
        data: { status: 'IN_PROGRESS', pairingMode: input.pairingMode, wildcardPlayerId: wildcard, drawnAt: new Date() },
      });
      await this.advance(tx, id, roundCount(created.length));
    }, TX);
    this.notifications.tournamentDrawn(groupId, id, userId);
    return this.get(groupId, id);
  }

  /** Carga o corrige el resultado de un cruce. Corregir no se puede si la ronda siguiente ya se jugó. */
  async result(groupId: string, id: string, slotId: string, userId: string, input: SlotResultInput): Promise<TournamentDetail> {
    const newMatchId = await this.prisma.$transaction(async (tx) => {
      let created: string | null = null;
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${'tournament:' + id}))`;
      const t = await tx.tournament.findFirst({ where: { id, groupId }, include: { pairs: true } });
      if (!t) throw new NotFoundException('Torneo no encontrado');
      if (t.status !== 'IN_PROGRESS' && t.status !== 'FINISHED') throw new ConflictException('El torneo no está en juego');
      const slot = await tx.tournamentSlot.findFirst({ where: { id: slotId, tournamentId: id } });
      if (!slot) throw new NotFoundException('Cruce no encontrado');
      if (!slot.pairBId) throw new BadRequestException('Esta pareja pasa directo');
      const format = t.matchFormat as MatchFormat;
      if (format === 'ONE_SET' && input.sets.length !== 1) throw new BadRequestException('Este torneo se juega a un set');
      let winner;
      try {
        winner = matchWinner(input.sets, format);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
      const winnerPairId = winner === 'A' ? slot.pairAId : slot.pairBId;
      const rounds = roundCount(t.pairs.length);

      const next = await tx.tournamentSlot.findFirst({ where: { tournamentId: id, round: slot.round + 1, position: Math.floor(slot.position / 2) } });
      if (next?.matchId) throw new ConflictException('La ronda siguiente ya se jugó: corregí primero ese partido');
      if (next && slot.winnerPairId !== winnerPairId) await tx.tournamentSlot.delete({ where: { id: next.id } });

      if (slot.matchId) {
        await tx.match.update({ where: { id: slot.matchId }, data: { sets: input.sets, winner, updatedById: userId } });
      } else {
        const pair = (pid: string) => t.pairs.find((p) => p.id === pid)!;
        const a = pair(slot.pairAId);
        const b = pair(slot.pairBId);
        const match = await tx.match.create({
          data: {
            groupId,
            tournamentId: id,
            playedAt: new Date(),
            format,
            sets: input.sets,
            winner,
            createdById: userId,
            participants: {
              create: [
                { playerId: a.player1Id, team: 'A' }, { playerId: a.player2Id, team: 'A' },
                { playerId: b.player1Id, team: 'B' }, { playerId: b.player2Id, team: 'B' },
              ],
            },
          },
        });
        await tx.tournamentSlot.update({ where: { id: slot.id }, data: { matchId: match.id } });
        created = match.id;
      }
      await tx.tournamentSlot.update({ where: { id: slot.id }, data: { winnerPairId } });

      if (slot.round === rounds) {
        const runnerUp = winnerPairId === slot.pairAId ? slot.pairBId : slot.pairAId;
        await tx.tournament.update({
          where: { id },
          data: { status: 'FINISHED', championPairId: winnerPairId, runnerUpPairId: runnerUp, finishedAt: t.finishedAt ?? new Date() },
        });
      } else {
        await this.advance(tx, id, rounds);
      }
      await recalculateGroup(tx, groupId);
      return created;
    }, TX);
    if (newMatchId) this.notifications.matchLoaded(groupId, newMatchId, userId);
    return this.get(groupId, id);
  }

  /** Lo que se jugó queda y cuenta para el ELO; no hay bonus. */
  async cancel(groupId: string, id: string): Promise<TournamentDetail> {
    const { count } = await this.prisma.tournament.updateMany({ where: { id, groupId, status: 'IN_PROGRESS' }, data: { status: 'CANCELLED' } });
    if (!count) {
      const exists = await this.prisma.tournament.count({ where: { id, groupId } });
      if (!exists) throw new NotFoundException('Torneo no encontrado');
      throw new ConflictException('Solo se cancela un torneo en juego');
    }
    return this.get(groupId, id);
  }

  // ───────────── internos ─────────────

  private async draft(tx: Tx, groupId: string, id: string) {
    const t = await tx.tournament.findFirst({ where: { id, groupId } });
    if (!t) throw new NotFoundException('Torneo no encontrado');
    if (t.status !== 'DRAFT') throw new ConflictException('El torneo ya se sorteó');
    return t;
  }

  private async assertPlayers(tx: Tx | PrismaService, groupId: string, ids: string[]) {
    const n = await tx.player.count({ where: { id: { in: ids }, groupId, active: true } });
    if (n !== new Set(ids).size) throw new BadRequestException('Algún jugador no es del grupo');
  }

  /** ELO histórico; quien todavía no jugó, el inicial del grupo. */
  private async ratings(tx: Tx | PrismaService, groupId: string, ids: string[]) {
    const group = await tx.group.findUniqueOrThrow({ where: { id: groupId }, select: { eloConfig: true } });
    const initial = parseEloConfig(group.eloConfig).initialRating;
    const rows = await tx.playerRating.findMany({ where: { playerId: { in: ids }, seasonId: null } });
    const by = new Map(rows.map((r) => [r.playerId, r.rating]));
    return new Map(ids.map((id) => [id, by.get(id) ?? initial]));
  }

  /** Crea los cruces de la ronda siguiente cuyos dos lados ya tienen ganador. */
  private async advance(tx: Tx, id: string, rounds: number) {
    const slots = await tx.tournamentSlot.findMany({ where: { tournamentId: id } });
    const at = (r: number, p: number) => slots.find((s) => s.round === r && s.position === p);
    for (let r = 1; r < rounds; r++) {
      for (const s of slots.filter((x) => x.round === r && x.position % 2 === 0)) {
        const sib = at(r, s.position + 1);
        if (!s.winnerPairId || !sib?.winnerPairId || at(r + 1, s.position / 2)) continue;
        slots.push(
          await tx.tournamentSlot.create({
            data: { tournamentId: id, round: r + 1, position: s.position / 2, pairAId: s.winnerPairId, pairBId: sib.winnerPairId },
          }),
        );
      }
    }
  }
}
