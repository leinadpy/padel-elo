import { z } from 'zod';
import { CourtSide, MatchFormat, Team } from './enums';

export const SetScore = z.object({
  a: z.number().int().min(0).max(7),
  b: z.number().int().min(0).max(7),
  tiebreak: z.object({ a: z.number().int().min(0), b: z.number().int().min(0) }).optional(),
});
export type SetScore = z.infer<typeof SetScore>;

export const MatchParticipantInput = z.object({
  playerId: z.string().min(1),
  team: Team,
  side: CourtSide.optional(),
  doubleFaults: z.number().int().min(0).optional(),
});

export const MatchInput = z
  .object({
    playedAt: z.coerce.date(),
    format: MatchFormat,
    venueId: z.string().optional(),
    sets: z.array(SetScore).min(1).max(3),
    participants: z.array(MatchParticipantInput).length(4),
  })
  .superRefine((m, ctx) => {
    const ids = new Set(m.participants.map((p) => p.playerId));
    if (ids.size !== 4) ctx.addIssue({ code: 'custom', message: 'Los 4 jugadores deben ser distintos' });
    const a = m.participants.filter((p) => p.team === 'A').length;
    if (a !== 2) ctx.addIssue({ code: 'custom', message: 'Cada equipo debe tener 2 jugadores' });
    if (m.format === 'ONE_SET' && m.sets.length !== 1)
      ctx.addIssue({ code: 'custom', message: 'Un partido a un set lleva exactamente un set' });
    try {
      matchWinner(m.sets, m.format);
    } catch (e) {
      ctx.addIssue({ code: 'custom', message: (e as Error).message });
    }
  });
export type MatchInput = z.infer<typeof MatchInput>;

function setWinner(s: SetScore): Team {
  if (s.a === s.b) throw new Error('Un set no puede terminar empatado');
  const hi = Math.max(s.a, s.b);
  const lo = Math.min(s.a, s.b);
  const valid = (hi === 6 && lo <= 4) || (hi === 7 && (lo === 5 || lo === 6));
  if (!valid) throw new Error(`Resultado de set inválido: ${s.a}-${s.b}`);
  const winner: Team = s.a > s.b ? 'A' : 'B';
  if (s.tiebreak) {
    if (lo !== 6) throw new Error(`Solo un set 7-6 lleva tie-break (${s.a}-${s.b})`);
    const tbHi = Math.max(s.tiebreak.a, s.tiebreak.b);
    const tbLo = Math.min(s.tiebreak.a, s.tiebreak.b);
    if (tbHi < 7 || tbHi - tbLo < 2) throw new Error(`Tie-break inválido: ${s.tiebreak.a}-${s.tiebreak.b}`);
    if ((s.tiebreak.a > s.tiebreak.b ? 'A' : 'B') !== winner)
      throw new Error('El tie-break lo tiene que ganar quien gana el set');
  }
  return winner;
}

/** Ganador del partido según los sets; valida que el partido esté terminado y sin sets de más. */
export function matchWinner(sets: SetScore[], format: MatchFormat): Team {
  const need = format === 'ONE_SET' ? 1 : 2;
  const won = { A: 0, B: 0 };
  for (let i = 0; i < sets.length; i++) {
    if (won.A === need || won.B === need) throw new Error('Hay sets después de que el partido terminó');
    won[setWinner(sets[i])]++;
  }
  if (won.A === need) return 'A';
  if (won.B === need) return 'B';
  throw new Error('El partido no está terminado');
}

export function gamesTotals(sets: SetScore[]): { a: number; b: number } {
  return sets.reduce((t, s) => ({ a: t.a + s.a, b: t.b + s.b }), { a: 0, b: 0 });
}
