import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PlayerHistoryItem, PlayerProfile, PlayerStanding, PlayerSummary, SetScore, UpdatePlayerInput } from '@padel-elo/shared';
import { activeInvite } from '../groups/groups.service';
import { PrismaService } from '../prisma/prisma.service';

const HISTORY_LIMIT = 30;

@Injectable()
export class PlayersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Jugadores dados de baja, para poder reactivarlos. */
  async inactive(groupId: string): Promise<PlayerSummary[]> {
    const rows = await this.prisma.player.findMany({ where: { groupId, active: false }, orderBy: { displayName: 'asc' } });
    return rows.map((p) => summary(p, false));
  }

  async profile(groupId: string, playerId: string, now = new Date()): Promise<PlayerProfile> {
    const player = await this.prisma.player.findFirst({
      where: { id: playerId, groupId },
      include: { invites: { where: activeInvite(now), select: { id: true }, take: 1 } },
    });
    if (!player) throw new NotFoundException('Jugador no encontrado');

    const [ratings, seasons] = await Promise.all([
      this.prisma.playerRating.findMany({ where: { playerId } }),
      this.prisma.season.findMany({ where: { groupId }, orderBy: { startDate: 'desc' } }),
    ]);
    // Puesto: cuántos activos del mismo ámbito tienen más puntos.
    const above = await Promise.all(
      ratings.map((r) =>
        player.active
          ? this.prisma.playerRating.count({ where: { seasonId: r.seasonId, rating: { gt: r.rating }, player: { groupId, active: true } } })
          : Promise.resolve(null),
      ),
    );
    const standingOf = (r: (typeof ratings)[number], i: number, name: string, current: boolean): PlayerStanding => ({
      seasonId: r.seasonId,
      name,
      current,
      rating: Math.round(r.rating),
      position: above[i] === null ? null : above[i]! + 1,
      gamesPlayed: r.gamesPlayed,
      wins: r.wins,
    });
    const standings: PlayerStanding[] = [];
    const hi = ratings.findIndex((r) => r.seasonId === null);
    if (hi >= 0) standings.push(standingOf(ratings[hi], hi, 'Histórico', false));
    for (const s of seasons) {
      const i = ratings.findIndex((r) => r.seasonId === s.id);
      if (i >= 0) standings.push(standingOf(ratings[i], i, s.name, s.startDate <= now && now < s.endDate));
    }

    const changes = await this.prisma.ratingChange.findMany({
      where: { playerId, seasonId: null },
      orderBy: { seq: 'desc' },
      take: HISTORY_LIMIT,
      include: {
        match: { include: { participants: { include: { player: { select: { displayName: true } } } } } },
        tournament: { select: { name: true } },
      },
    });
    const history: PlayerHistoryItem[] = changes.map((c) => {
      const base = { at: c.at.toISOString(), delta: Math.round(c.delta), rating: Math.round(c.after) };
      if (c.kind !== 'MATCH' || !c.match) {
        return {
          ...base, kind: 'TOURNAMENT_BONUS', matchId: null, won: null, partner: null, rivals: [], sets: null, mySide: null,
          tournamentName: c.tournament?.name ?? null,
        };
      }
      const me = c.match.participants.find((p) => p.playerId === playerId)!;
      return {
        ...base,
        kind: 'MATCH',
        matchId: c.match.id,
        won: c.match.winner === me.team,
        partner: c.match.participants.find((p) => p.team === me.team && p.playerId !== playerId)?.player.displayName ?? null,
        rivals: c.match.participants.filter((p) => p.team !== me.team).map((p) => p.player.displayName),
        sets: c.match.sets as unknown as SetScore[],
        mySide: me.team as 'A' | 'B',
        tournamentName: null,
      };
    });
    return { player: summary(player, player.invites.length > 0), standings, history };
  }

  async update(groupId: string, playerId: string, input: UpdatePlayerInput): Promise<PlayerSummary> {
    const player = await this.prisma.player.findFirst({ where: { id: playerId, groupId } });
    if (!player) throw new NotFoundException('Jugador no encontrado');
    const name = input.displayName ?? player.displayName;
    const active = input.active ?? player.active;
    if (active) {
      const clash = await this.prisma.player.findFirst({
        where: { groupId, active: true, id: { not: playerId }, displayName: { equals: name, mode: 'insensitive' } },
      });
      if (clash) throw new ConflictException(`Ya hay un jugador llamado ${clash.displayName}`);
    }
    const p = await this.prisma.player.update({
      where: { id: playerId },
      data: { displayName: name, side: input.side ?? player.side, active },
    });
    return summary(p, false);
  }
}

function summary(p: { id: string; displayName: string; side: string; active: boolean; userId: string | null }, invitePending: boolean): PlayerSummary {
  return { id: p.id, displayName: p.displayName, side: p.side as PlayerSummary['side'], active: p.active, hasAccount: !!p.userId, invitePending };
}
