import { describe, expect, it } from 'vitest';
import { DrawInput, firstRound, makePairs, roundCount, roundLabel, seedOrder, shuffle, TournamentInput } from './tournament';

const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe('torneo relámpago', () => {
  it('BALANCED junta al mejor con el peor', () => {
    const ps = [{ id: 'a', rating: 1100 }, { id: 'b', rating: 900 }, { id: 'c', rating: 1050 }, { id: 'd', rating: 1000 }];
    expect(makePairs(ps, 'BALANCED')).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('RANDOM usa todos una vez y rechaza impares', () => {
    const ps = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, rating: 1000 }));
    const pairs = makePairs(ps, 'RANDOM', seq(0.3, 0.9, 0.1, 0.5));
    expect(pairs.flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(() => makePairs(ps.slice(1), 'RANDOM')).toThrow();
    expect(shuffle([1, 2, 3], seq(0))).toHaveLength(3);
  });

  it('el cuadro reparte byes a los mejores sembrados', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(roundCount(2)).toBe(1);
    expect(roundCount(5)).toBe(3);
    // 6 parejas en cuadro de 8: las cabezas 1 y 2 pasan directo.
    const r1 = firstRound(['s1', 's2', 's3', 's4', 's5', 's6']);
    expect(r1).toEqual([
      { position: 0, a: 's1', b: null },
      { position: 1, a: 's4', b: 's5' },
      { position: 2, a: 's2', b: null },
      { position: 3, a: 's3', b: 's6' },
    ]);
    expect(firstRound(['x', 'y'])).toEqual([{ position: 0, a: 'x', b: 'y' }]);
  });

  it('nombra las rondas desde la final', () => {
    expect([1, 2, 3].map((r) => roundLabel(r, 3))).toEqual(['Cuartos', 'Semifinal', 'Final']);
    expect(roundLabel(1, 5)).toBe('Ronda 1');
  });

  it('valida la inscripción', () => {
    expect(TournamentInput.safeParse({ name: 'X', playerIds: ['a', 'b', 'c'] }).success).toBe(false);
    expect(TournamentInput.safeParse({ name: 'X', playerIds: ['a', 'b', 'c', 'c'] }).success).toBe(false);
    expect(TournamentInput.parse({ name: 'X', playerIds: ['a', 'b', 'c', 'd'] })).toMatchObject({ matchFormat: 'ONE_SET', bonusChampion: 15, bonusRunnerUp: 8 });
    expect(DrawInput.safeParse({ pairingMode: 'MANUAL', pairs: [['a', 'b']] }).success).toBe(true);
  });
});
