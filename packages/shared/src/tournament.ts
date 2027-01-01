import { z } from 'zod';
import { MatchFormat, PairingMode, type TournamentStatus } from './enums';
import { SetScore } from './match';

/** Alta o edición (solo en borrador) de un torneo relámpago. */
export const TournamentInput = z
  .object({
    name: z.string().trim().min(1, 'Falta el nombre').max(40, 'Máximo 40 caracteres'),
    matchFormat: MatchFormat.default('ONE_SET'),
    bonusChampion: z.number().min(0).max(100).default(15),
    bonusRunnerUp: z.number().min(0).max(100).default(8),
    playerIds: z.array(z.string().min(1)).min(4, 'Hacen falta al menos 4 jugadores').max(32, 'Máximo 32 jugadores'),
  })
  .refine((t) => new Set(t.playerIds).size === t.playerIds.length, { message: 'Hay jugadores repetidos', path: ['playerIds'] });
export type TournamentInput = z.infer<typeof TournamentInput>;

/**
 * Sorteo: arma las parejas y el cuadro. Con cantidad impar de inscriptos hace falta un comodín,
 * un jugador del grupo que no está inscripto y completa la pareja que falta.
 */
export const DrawInput = z.object({
  pairingMode: PairingMode,
  /** Solo MANUAL: todas las parejas, cada inscripto (y el comodín) exactamente una vez. */
  pairs: z.array(z.tuple([z.string().min(1), z.string().min(1)])).optional(),
  wildcardPlayerId: z.string().min(1).optional(),
});
export type DrawInput = z.infer<typeof DrawInput>;

export const SlotResultInput = z.object({ sets: z.array(SetScore).min(1).max(3) });
export type SlotResultInput = z.infer<typeof SlotResultInput>;

export interface TournamentPlayerRef {
  playerId: string;
  displayName: string;
}

export interface TournamentSummary {
  id: string;
  name: string;
  status: TournamentStatus;
  matchFormat: z.infer<typeof MatchFormat>;
  bonusChampion: number;
  bonusRunnerUp: number;
  entrantCount: number;
  /** Nombres de la pareja campeona, si terminó. */
  champions: string[] | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface TournamentPairView {
  id: string;
  /** 1 = cabeza de serie. */
  seed: number;
  players: TournamentPlayerRef[];
  wildcard: boolean;
}

export interface TournamentSlotView {
  id: string;
  round: number;
  position: number;
  pairAId: string;
  /** null = pasa directo (bye). */
  pairBId: string | null;
  winnerPairId: string | null;
  matchId: string | null;
  sets: SetScore[] | null;
  /** Se puede cargar o corregir: la ronda siguiente todavía no se jugó. */
  editable: boolean;
}

export interface TournamentDetail extends TournamentSummary {
  pairingMode: z.infer<typeof PairingMode> | null;
  /** Inscriptos con su ELO histórico, del mejor al peor. */
  entries: (TournamentPlayerRef & { rating: number })[];
  wildcard: TournamentPlayerRef | null;
  pairs: TournamentPairView[];
  rounds: number;
  slots: TournamentSlotView[];
  championPairId: string | null;
  runnerUpPairId: string | null;
}

// ───────────── Cuadro ─────────────

/** Mezcla con un generador inyectable (los tests pasan uno fijo). */
export function shuffle<T>(items: T[], rand: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** RANDOM: parejas al azar. BALANCED: el mejor con el peor, el segundo con el anteúltimo… */
export function makePairs(
  players: { id: string; rating: number }[],
  mode: 'RANDOM' | 'BALANCED',
  rand: () => number = Math.random,
): [string, string][] {
  if (players.length % 2) throw new Error('Hace falta una cantidad par de jugadores');
  if (mode === 'RANDOM') {
    const s = shuffle(players, rand);
    return Array.from({ length: s.length / 2 }, (_, i) => [s[2 * i].id, s[2 * i + 1].id]);
  }
  const sorted = [...players].sort((x, y) => y.rating - x.rating || x.id.localeCompare(y.id));
  const n = sorted.length;
  return Array.from({ length: n / 2 }, (_, i) => [sorted[i].id, sorted[n - 1 - i].id]);
}

/** Cantidad de rondas para `pairs` parejas (cuadro a la potencia de 2 siguiente). */
export function roundCount(pairs: number): number {
  return Math.max(1, Math.ceil(Math.log2(pairs)));
}

/** Orden clásico de cabezas de serie: 1 y 2 solo se cruzan en la final. [1, 8, 4, 5, 2, 7, 3, 6] para 8. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/**
 * Primera ronda para parejas ya ordenadas por cabeza de serie (índice 0 = seed 1).
 * Los mejores sembrados reciben los byes.
 */
export function firstRound<T>(seeded: T[]): { position: number; a: T; b: T | null }[] {
  const size = 2 ** roundCount(seeded.length);
  const order = seedOrder(size);
  return Array.from({ length: size / 2 }, (_, p) => {
    const [x, y] = [order[2 * p], order[2 * p + 1]];
    return { position: p, a: seeded[x - 1], b: y <= seeded.length ? seeded[y - 1] : null };
  });
}

/** "Final", "Semifinal", "Cuartos", "Octavos" o "Ronda N". */
export function roundLabel(round: number, rounds: number): string {
  const fromEnd = rounds - round;
  return ['Final', 'Semifinal', 'Cuartos', 'Octavos'][fromEnd] ?? `Ronda ${round}`;
}
