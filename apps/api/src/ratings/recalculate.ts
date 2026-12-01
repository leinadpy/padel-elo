import { computeRatings, gamesTotals, parseEloConfig, type SetScore, type Team } from '@padel-elo/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * Regenera PlayerRating, RatingChange y Match.seasonId de un grupo reproduciendo su historia (ELO.md §5).
 * Se llama dentro de la misma transacción que la escritura que lo motiva; toma el lock del grupo
 * para que dos recálculos del mismo grupo no se pisen.
 */
export async function recalculateGroup(tx: Tx, groupId: string): Promise<void> {
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${groupId}))`;

  const group = await tx.group.findUniqueOrThrow({ where: { id: groupId }, select: { eloConfig: true } });
  const [seasons, matches, tournaments] = await Promise.all([
    tx.season.findMany({ where: { groupId } }),
    tx.match.findMany({ where: { groupId }, include: { participants: true } }),
    tx.tournament.findMany({
      where: { groupId, status: 'FINISHED' },
      include: { pairs: true },
    }),
  ]);

  const result = computeRatings({
    config: parseEloConfig(group.eloConfig),
    seasons: seasons.map((s) => ({
      id: s.id, startDate: s.startDate, endDate: s.endDate,
      resetMode: s.resetMode as 'FULL' | 'SOFT', config: parseEloConfig(s.eloConfig),
    })),
    matches: matches.map((m) => ({
      id: m.id,
      playedAt: m.playedAt,
      winner: m.winner as Team,
      games: gamesTotals(m.sets as unknown as SetScore[]),
      participants: m.participants.map((p) => ({ playerId: p.playerId, team: p.team as Team, doubleFaults: p.doubleFaults })),
    })),
    bonuses: tournaments.flatMap((t) => {
      const pair = (id: string | null) => t.pairs.find((p) => p.id === id);
      const champ = pair(t.championPairId);
      const runner = pair(t.runnerUpPairId);
      const awards = [
        ...(champ ? [champ.player1Id, champ.player2Id].map((playerId) => ({ playerId, points: t.bonusChampion })) : []),
        ...(runner ? [runner.player1Id, runner.player2Id].map((playerId) => ({ playerId, points: t.bonusRunnerUp })) : []),
      ].filter((a) => a.points !== 0);
      return t.finishedAt && awards.length ? [{ tournamentId: t.id, at: t.finishedAt, awards }] : [];
    }),
  });

  const playerIds = (await tx.player.findMany({ where: { groupId }, select: { id: true } })).map((p) => p.id);
  await tx.ratingChange.deleteMany({ where: { playerId: { in: playerIds } } });
  await tx.playerRating.deleteMany({ where: { playerId: { in: playerIds } } });
  await tx.playerRating.createMany({ data: result.ratings });
  await tx.ratingChange.createMany({ data: result.changes });

  // Match.seasonId derivado: solo se escriben los que cambiaron.
  for (const m of matches) {
    const seasonId = result.matchSeason.get(m.id) ?? null;
    if (seasonId !== m.seasonId) await tx.match.update({ where: { id: m.id }, data: { seasonId } });
  }
}

/** Atajo fuera de una transacción existente. */
export function recalculateGroupNow(prisma: PrismaClient, groupId: string) {
  return prisma.$transaction((tx) => recalculateGroup(tx, groupId), { timeout: 60_000 });
}
