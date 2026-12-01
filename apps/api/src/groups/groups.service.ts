import { Injectable, NotFoundException } from '@nestjs/common';
import type { GroupRole, GroupSummary, RankingResponse, SeasonResetMode, SeasonSummary } from '@padel-elo/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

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
