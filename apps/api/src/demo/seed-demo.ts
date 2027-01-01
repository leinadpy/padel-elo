import { DEFAULT_ELO_CONFIG, matchWinner, type SetScore, type Team } from '@padel-elo/shared';
import type { PrismaClient } from '../generated/prisma/client';
import { deleteGroup } from '../groups/delete-group';
import { recalculateGroupNow } from '../ratings/recalculate';

/** Cuentas del demo: sin contraseña, dominio reservado (.invalid) para que nunca reciban mails. */
export const DEMO_USER_EMAIL = 'demo@demo.invalid';
const DEMO_OWNER_EMAIL = 'demo-admin@demo.invalid';
const DEMO_INVITE_CODE = 'DEMO2026';
const TZ_OFFSET_H = 3; // America/Argentina/Buenos_Aires = UTC−3, sin horario de verano

/** Generador pseudoaleatorio con semilla (mulberry32): el demo sale siempre igual. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nivel oculto de cada jugador: solo sirve para que el ranking del demo sea creíble. */
const PLAYERS: [string, number, 'DRIVE' | 'REVES' | 'BOTH'][] = [
  ['Martín', 1.3, 'REVES'], ['Valentina', 1.25, 'DRIVE'], ['Sofía', 1.2, 'REVES'], ['Camila', 1.1, 'DRIVE'],
  ['Diego', 1.0, 'BOTH'], ['Tomás', 0.95, 'DRIVE'], ['Alex', 0.9, 'BOTH'], ['Nicolás', 0.9, 'REVES'],
  ['Mateo', 0.85, 'DRIVE'], ['Julieta', 0.85, 'REVES'], ['Lucía', 0.8, 'DRIVE'], ['Paula', 0.8, 'BOTH'],
];

/** Medianoche local de una fecha YYYY-MM-DD, en UTC. */
const localMidnight = (ymd: string) => new Date(`${ymd}T0${TZ_OFFSET_H}:00:00Z`);
const localAt = (day: Date, hour: number) => new Date(day.getTime() + hour * 3600_000);

function playSets(rand: () => number, pA: number, bestOf: 1 | 3): SetScore[] {
  const sets: SetScore[] = [];
  const won = { A: 0, B: 0 };
  const need = bestOf === 1 ? 1 : 2;
  while (won.A < need && won.B < need) {
    const w: Team = rand() < pA ? 'A' : 'B';
    const r = rand();
    let hi = 6, lo = Math.floor(rand() * 5); // 6-0 … 6-4
    let tiebreak: SetScore['tiebreak'];
    if (r > 0.85) { hi = 7; lo = 6; const l = Math.floor(rand() * 6); tiebreak = w === 'A' ? { a: 7, b: l } : { a: l, b: 7 }; }
    else if (r > 0.7) { hi = 7; lo = 5; }
    sets.push(w === 'A' ? { a: hi, b: lo, ...(tiebreak && { tiebreak }) } : { a: lo, b: hi, ...(tiebreak && { tiebreak }) });
    won[w]++;
  }
  return sets;
}

/**
 * Borra y vuelve a crear el grupo demo "Pádel de los martes": 12 jugadores, 3 temporadas,
 * ~6 meses de partidos los martes y jueves, y un torneo relámpago terminado. Idempotente.
 */
export async function seedDemo(prisma: PrismaClient): Promise<{ groupId: string; matches: number }> {
  const rand = rng(20261117);

  // Limpiar el demo anterior.
  const old = await prisma.group.findMany({ where: { isDemo: true }, select: { id: true } });
  for (const g of old) await prisma.$transaction((tx) => deleteGroup(tx, g.id));
  await prisma.user.deleteMany({ where: { email: { in: [DEMO_USER_EMAIL, DEMO_OWNER_EMAIL] } } });

  const owner = await prisma.user.create({ data: { email: DEMO_OWNER_EMAIL, name: 'Martín' } });
  const demoUser = await prisma.user.create({ data: { email: DEMO_USER_EMAIL, name: 'Alex' } });

  const group = await prisma.group.create({
    data: {
      name: 'Pádel de los martes (demo)',
      description: 'Grupo de ejemplo con datos inventados',
      inviteCode: DEMO_INVITE_CODE,
      timezone: 'America/Argentina/Buenos_Aires',
      isDemo: true,
      ownerId: owner.id,
      eloConfig: DEFAULT_ELO_CONFIG,
      members: {
        create: [
          { userId: owner.id, role: 'ADMIN' },
          { userId: demoUser.id, role: 'PLAYER' },
        ],
      },
      venues: { create: [{ name: 'Club de la esquina' }, { name: 'Canchas del parque' }] },
    },
    include: { venues: true },
  });

  const players = new Map<string, { id: string; skill: number }>();
  for (const [name, skill, side] of PLAYERS) {
    const userId = name === 'Martín' ? owner.id : name === 'Alex' ? demoUser.id : null;
    const p = await prisma.player.create({ data: { groupId: group.id, displayName: name, side, userId } });
    players.set(name, { id: p.id, skill });
  }
  const names = [...players.keys()];

  const seasonDefs: [string, string, string, 'FULL' | 'SOFT'][] = [
    ['Junio – Julio', '2026-06-01', '2026-08-01', 'FULL'],
    ['Agosto – Septiembre', '2026-08-01', '2026-10-01', 'SOFT'],
    ['Octubre – Noviembre', '2026-10-01', '2026-12-01', 'FULL'],
  ];
  for (const [name, start, end, resetMode] of seasonDefs) {
    await prisma.season.create({
      data: { groupId: group.id, name, startDate: localMidnight(start), endDate: localMidnight(end), resetMode, eloConfig: DEFAULT_ELO_CONFIG },
    });
  }

  const teamStrength = (team: string[]) => Math.pow(team.reduce((s, n) => s + players.get(n)!.skill, 0), 3);
  const shuffle = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  async function createMatch(opts: { playedAt: Date; teamA: string[]; teamB: string[]; bestOf: 1 | 3; tournamentId?: string }) {
    const pA = teamStrength(opts.teamA) / (teamStrength(opts.teamA) + teamStrength(opts.teamB));
    const sets = playSets(rand, pA, opts.bestOf);
    const format = opts.bestOf === 1 ? 'ONE_SET' : 'BEST_OF_3';
    const winner = matchWinner(sets, format);
    const recordDF = rand() < 0.3;
    const sides = (team: string[]) => (rand() < 0.5 ? ['DRIVE', 'REVES'] : ['REVES', 'DRIVE']).map((s, i) => [team[i], s]);
    return prisma.match.create({
      data: {
        groupId: group.id,
        tournamentId: opts.tournamentId,
        venueId: group.venues[Math.floor(rand() * group.venues.length)].id,
        playedAt: opts.playedAt,
        format,
        sets,
        winner,
        createdById: owner.id,
        participants: {
          create: [
            ...sides(opts.teamA).map(([n, side]) => ({ n, side, team: 'A' })),
            ...sides(opts.teamB).map(([n, side]) => ({ n, side, team: 'B' })),
          ].map(({ n, side, team }) => ({
            playerId: players.get(n)!.id, team, side,
            doubleFaults: recordDF ? Math.floor(rand() * 3) : null,
          })),
        },
      },
    });
  }

  // Martes y jueves a las 20 h, del 2 de junio al 26 de noviembre: 3 partidos por noche.
  let count = 0;
  for (let day = localMidnight('2026-06-02'); day < localMidnight('2026-11-27'); day = new Date(day.getTime() + 86400_000)) {
    const dow = new Date(day.getTime() - TZ_OFFSET_H * 3600_000).getUTCDay();
    if (dow !== 2 && dow !== 4) continue;
    for (let k = 0; k < 3; k++) {
      const four = shuffle(names).slice(0, 4);
      await createMatch({ playedAt: localAt(day, 20 + k), teamA: four.slice(0, 2), teamB: four.slice(2), bestOf: 3 });
      count++;
    }
  }

  // Torneo relámpago: sábado 19 de septiembre, 8 inscriptos, parejas equilibradas, a un set.
  const tDay = localMidnight('2026-09-19');
  const entrants = ['Martín', 'Valentina', 'Sofía', 'Camila', 'Diego', 'Tomás', 'Alex', 'Julieta'];
  const tournament = await prisma.tournament.create({
    data: {
      groupId: group.id, name: 'Relámpago de primavera', status: 'IN_PROGRESS', pairingMode: 'BALANCED',
      matchFormat: 'ONE_SET', bonusChampion: 15, bonusRunnerUp: 8, drawnAt: localAt(tDay, 10), createdById: owner.id,
      entries: { create: entrants.map((n) => ({ playerId: players.get(n)!.id })) },
    },
  });
  // BALANCED: el mejor con el peor, y así hacia adentro.
  const pairNames: [string, string][] = [['Martín', 'Julieta'], ['Valentina', 'Alex'], ['Sofía', 'Tomás'], ['Camila', 'Diego']];
  const pairs: { id: string }[] = [];
  for (const [i, [a, b]] of pairNames.entries()) {
    pairs.push(await prisma.tournamentPair.create({
      data: { tournamentId: tournament.id, seed: i + 1, player1Id: players.get(a)!.id, player2Id: players.get(b)!.id },
    }));
  }
  const pairOf = (id: string) => pairNames[pairs.findIndex((p) => p.id === id)];

  async function playSlot(round: number, position: number, aId: string, bId: string, hour: number) {
    const m = await createMatch({ playedAt: localAt(tDay, hour), teamA: pairOf(aId), teamB: pairOf(bId), bestOf: 1, tournamentId: tournament.id });
    const winnerPairId = m.winner === 'A' ? aId : bId;
    await prisma.tournamentSlot.create({
      data: { tournamentId: tournament.id, round, position, pairAId: aId, pairBId: bId, matchId: m.id, winnerPairId },
    });
    count++;
    return { winnerPairId, loserPairId: winnerPairId === aId ? bId : aId };
  }
  const semi1 = await playSlot(1, 0, pairs[0].id, pairs[3].id, 11);
  const semi2 = await playSlot(1, 1, pairs[1].id, pairs[2].id, 11);
  const final = await playSlot(2, 0, semi1.winnerPairId, semi2.winnerPairId, 13);
  await prisma.tournament.update({
    where: { id: tournament.id },
    data: { status: 'FINISHED', championPairId: final.winnerPairId, runnerUpPairId: final.loserPairId, finishedAt: localAt(tDay, 14) },
  });

  await recalculateGroupNow(prisma, group.id);
  return { groupId: group.id, matches: count };
}
