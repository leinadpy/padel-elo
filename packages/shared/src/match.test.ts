import { describe, expect, it } from 'vitest';
import { MatchInput, matchWinner } from './match';

const players = [
  { playerId: 'a1', team: 'A' }, { playerId: 'a2', team: 'A' },
  { playerId: 'b1', team: 'B' }, { playerId: 'b2', team: 'B' },
] as const;
const input = (sets: object[], format = 'BEST_OF_3') => ({ playedAt: '2026-12-01T20:00:00Z', format, sets, participants: players });

describe('matchWinner', () => {
  it('gana quien gana 2 sets', () => {
    expect(matchWinner([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 7, b: 5 }], 'BEST_OF_3')).toBe('A');
    expect(matchWinner([{ a: 2, b: 6 }, { a: 4, b: 6 }], 'BEST_OF_3')).toBe('B');
  });
  it('rechaza partidos sin terminar o con sets de más', () => {
    expect(() => matchWinner([{ a: 6, b: 4 }], 'BEST_OF_3')).toThrow('no está terminado');
    expect(() => matchWinner([{ a: 6, b: 4 }, { a: 6, b: 4 }, { a: 6, b: 4 }], 'BEST_OF_3')).toThrow('después');
  });
  it('rechaza resultados de set imposibles', () => {
    for (const s of [{ a: 6, b: 5 }, { a: 7, b: 4 }, { a: 5, b: 3 }, { a: 6, b: 6 }]) {
      expect(() => matchWinner([s], 'ONE_SET')).toThrow();
    }
  });
  it('valida el tie-break', () => {
    expect(matchWinner([{ a: 7, b: 6, tiebreak: { a: 7, b: 5 } }], 'ONE_SET')).toBe('A');
    expect(matchWinner([{ a: 7, b: 6, tiebreak: { a: 12, b: 10 } }], 'ONE_SET')).toBe('A');
    expect(() => matchWinner([{ a: 7, b: 5, tiebreak: { a: 7, b: 5 } }], 'ONE_SET')).toThrow('Solo un set 7-6');
    expect(() => matchWinner([{ a: 7, b: 6, tiebreak: { a: 7, b: 6 } }], 'ONE_SET')).toThrow('Tie-break inválido');
    expect(() => matchWinner([{ a: 7, b: 6, tiebreak: { a: 3, b: 7 } }], 'ONE_SET')).toThrow('quien gana el set');
  });
});

describe('MatchInput', () => {
  it('acepta un partido válido', () => {
    expect(MatchInput.safeParse(input([{ a: 6, b: 3 }, { a: 6, b: 2 }])).success).toBe(true);
  });
  it('exige 4 jugadores distintos, 2 por equipo', () => {
    const dup = { ...input([{ a: 6, b: 3 }, { a: 6, b: 2 }]), participants: [...players.slice(0, 3), { playerId: 'a1', team: 'B' }] };
    expect(MatchInput.safeParse(dup).success).toBe(false);
    const unbalanced = { ...input([{ a: 6, b: 3 }, { a: 6, b: 2 }]), participants: players.map((p) => ({ ...p, team: 'A' })) };
    expect(MatchInput.safeParse(unbalanced).success).toBe(false);
  });
  it('a un set lleva exactamente un set', () => {
    expect(MatchInput.safeParse(input([{ a: 6, b: 3 }, { a: 6, b: 2 }], 'ONE_SET')).success).toBe(false);
  });
});
