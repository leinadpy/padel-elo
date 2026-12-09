import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DEFAULT_ELO_CONFIG,
  type CreateGroupInput,
  type CreatePlayerInput,
  type GroupRole,
  type GroupSummary,
  type PlayerSummary,
  type RankingResponse,
  type SeasonResetMode,
  type SeasonSummary,
} from '@padel-elo/shared';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

/** Sin 0/O ni 1/I/L: el código se dicta y se tipea a mano. */
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const inviteCode = () => Array.from({ length: 8 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');

function assertTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('es', { timeZone: tz });
  } catch {
    throw new BadRequestException(`Zona horaria inválida: ${tz}`);
  }
}

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: CreateGroupInput): Promise<GroupSummary> {
    assertTimezone(input.timezone);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const group = await this.prisma.group.create({
          data: {
            name: input.name,
            description: input.description || null,
            timezone: input.timezone,
            inviteCode: inviteCode(),
            ownerId: userId,
            eloConfig: DEFAULT_ELO_CONFIG,
            members: { create: { userId, role: 'ADMIN' } },
            players: { create: { displayName: user.name, userId } },
          },
        });
        return { id: group.id, name: group.name, description: group.description, isDemo: false, role: 'ADMIN', memberCount: 1 };
      } catch (e) {
        // Choque del código de invitación (único): probar con otro.
        if ((e as { code?: string }).code === 'P2002') continue;
        throw e;
      }
    }
    throw new ConflictException('No se pudo generar un código de invitación, probá de nuevo');
  }

  /** Jugadores activos, por nombre. */
  async players(groupId: string): Promise<PlayerSummary[]> {
    const players = await this.prisma.player.findMany({
      where: { groupId, active: true },
      orderBy: { displayName: 'asc' },
    });
    return players.map(toPlayerSummary);
  }

  async createPlayer(groupId: string, input: CreatePlayerInput): Promise<PlayerSummary> {
    const clash = await this.prisma.player.findFirst({
      where: { groupId, active: true, displayName: { equals: input.displayName, mode: 'insensitive' } },
    });
    if (clash) throw new ConflictException(`Ya hay un jugador llamado ${clash.displayName}`);
    const p = await this.prisma.player.create({ data: { groupId, displayName: input.displayName, side: input.side } });
    return toPlayerSummary(p);
  }

  async myGroups(userId: string): Promise<GroupSummary[]> {
    const memberships = await this.prisma.groupMember.findMany({
      where: { userId },
      include: { group: { include: { _count: { select: { members: true } } } } },
      orderBy: { joinedAt: 'asc' },
    });
    return memberships.map((m) => ({
      id: m.group.id,
      name: m.group.name,
      description: m.group.description,
      isDemo: m.group.isDemo,
      role: m.role as GroupRole,
      memberCount: m.group._count.members,
    }));
  }

  async seasons(groupId: string, now = new Date()): Promise<SeasonSummary[]> {
    const seasons = await this.prisma.season.findMany({ where: { groupId }, orderBy: { startDate: 'desc' } });
    return seasons.map((s) => ({
      id: s.id,
      name: s.name,
      startDate: s.startDate.toISOString(),
      endDate: s.endDate.toISOString(),
      resetMode: s.resetMode as SeasonResetMode,
      current: s.startDate <= now && now < s.endDate,
    }));
  }

  /** Ranking de una temporada o, sin seasonId, el histórico. Solo jugadores activos. */
  async ranking(groupId: string, userId: string, seasonId: string | null): Promise<RankingResponse> {
    if (seasonId) {
      const season = await this.prisma.season.findFirst({ where: { id: seasonId, groupId } });
      if (!season) throw new NotFoundException('Temporada no encontrada');
    }
    const ratings = await this.prisma.playerRating.findMany({
      where: { seasonId, player: { groupId, active: true } },
      include: { player: true },
      orderBy: [{ rating: 'desc' }, { gamesPlayed: 'desc' }],
    });
    // Último cambio de cada jugador en este ámbito.
    const last = await this.prisma.ratingChange.findMany({
      where: { seasonId, playerId: { in: ratings.map((r) => r.playerId) } },
      orderBy: { seq: 'desc' },
      distinct: ['playerId'],
      select: { playerId: true, delta: true },
    });
    const lastBy = new Map(last.map((c) => [c.playerId, c.delta]));
    return {
      seasonId,
      rows: ratings.map((r, i) => ({
        position: i + 1,
        playerId: r.playerId,
        displayName: r.player.displayName,
        rating: Math.round(r.rating),
        gamesPlayed: r.gamesPlayed,
        wins: r.wins,
        lastDelta: lastBy.has(r.playerId) ? Math.round(lastBy.get(r.playerId)!) : null,
        mine: r.player.userId === userId,
      })),
    };
  }
}

function toPlayerSummary(p: { id: string; displayName: string; side: string; active: boolean; userId: string | null }): PlayerSummary {
  return { id: p.id, displayName: p.displayName, side: p.side as PlayerSummary['side'], active: p.active, hasAccount: !!p.userId };
}
