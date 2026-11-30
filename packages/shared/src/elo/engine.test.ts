import { describe, expect, it } from 'vitest';
import { DEFAULT_ELO_CONFIG, EloConfig } from './config';
import { computeRatings, EngineMatch, expectedScore, marginMultiplier } from './engine';

const d = (s: string) => new Date(s);
let n = 0;
function match(at: string, a: [string, string], b: [string, string], winner: 'A' | 'B', games = { a: 6, b: 4 }): EngineMatch {
  return {
    id: `m${++n}`, playedAt: d(at), winner, games,
    participants: [
      { playerId: a[0], team: 'A' }, { playerId: a[1], team: 'A' },
      { playerId: b[0], team: 'B' }, { playerId: b[1], team: 'B' },
    ],
  };
}
const rating = (res: ReturnType<typeof computeRatings>, p: string, season: string | null = null) =>
  res.ratings.find((r) => r.playerId === p && r.seasonId === season)!;

describe('helpers', () => {
  it('expected 0.5 con ratings iguales', () => expect(expectedScore(1000, 1000)).toBe(0.5));
  it('margen', () => {
    expect(marginMultiplier({ a: 12, b: 0 }, 0.5)).toBe(1.5);
    expect(marginMultiplier({ a: 6, b: 6 }, 0.5)).toBe(1);
  });
});

describe('computeRatings', () => {
  it('todos arrancan en 1000 y la calibración suma/resta fijo', () => {
    const res = computeRatings({ config: DEFAULT_ELO_CONFIG, seasons: [], matches: [match('2026-01-01', ['a', 'b'], ['c', 'd'], 'A')] });
    expect(rating(res, 'a').rating).toBe(1020);
    expect(rating(res, 'c').rating).toBe(980);
    expect(rating(res, 'a').wins).toBe(1);
    expect(rating(res, 'c').gamesPlayed).toBe(1);
  });

  it('después de la calibración usa K, esperado y margen', () => {
    const config: EloConfig = { ...DEFAULT_ELO_CONFIG, calibrationMatches: 0 };
    const res = computeRatings({ config, seasons: [], matches: [match('2026-01-01', ['a', 'b'], ['c', 'd'], 'A', { a: 12, b: 0 })] });
    // 24 · 1.5 · (1 − 0.5) = 18
    expect(rating(res, 'a').rating).toBe(1018);
    expect(rating(res, 'd').rating).toBe(982);
  });

  it('penaliza dobles faltas con tope', () => {
    const config: EloConfig = { ...DEFAULT_ELO_CONFIG, calibrationMatches: 0, marginWeight: 0 };
    const m = match('2026-01-01', ['a', 'b'], ['c', 'd'], 'A');
    m.participants[0].doubleFaults = 20;
    const res = computeRatings({ config, seasons: [], matches: [m] });
    expect(rating(res, 'a').rating).toBe(1000 + 12 - 3);
    expect(rating(res, 'b').rating).toBe(1012);
  });

  it('lleva un ELO histórico y otro por temporada', () => {
    const seasons = [{ id: 's1', startDate: d('2026-02-01'), endDate: d('2026-03-01'), resetMode: 'FULL' as const }];
    const res = computeRatings({
      config: DEFAULT_ELO_CONFIG, seasons,
      matches: [
        match('2026-01-10', ['a', 'b'], ['c', 'd'], 'A'), // fuera de temporada
        match('2026-02-10', ['a', 'b'], ['c', 'd'], 'A'),
      ],
    });
    expect(rating(res, 'a').rating).toBe(1040);
    expect(rating(res, 'a', 's1').rating).toBe(1020);
    expect(res.matchSeason.get(res.changes[0].matchId!)).toBeNull();
    expect(res.changes.filter((c) => c.seasonId === 's1')).toHaveLength(4);
  });

  it('reset SOFT arranca la temporada a mitad de camino del histórico', () => {
    const seasons = [{ id: 's1', startDate: d('2026-02-01'), endDate: d('2026-03-01'), resetMode: 'SOFT' as const }];
    const res = computeRatings({
      config: DEFAULT_ELO_CONFIG, seasons,
      matches: [match('2026-01-10', ['a', 'b'], ['c', 'd'], 'A'), match('2026-02-10', ['a', 'b'], ['c', 'd'], 'B')],
    });
    // histórico antes de la temporada: 1020 → arranque SOFT 1010, pierde 20 → 990
    expect(rating(res, 'a', 's1').rating).toBe(990);
    expect(rating(res, 'a').rating).toBe(1000);
  });

  it('suma bonus de torneo en ambos ámbitos y numera seq en orden', () => {
    const seasons = [{ id: 's1', startDate: d('2026-01-01'), endDate: d('2026-12-31'), resetMode: 'FULL' as const }];
    const res = computeRatings({
      config: DEFAULT_ELO_CONFIG, seasons,
      matches: [match('2026-05-01T10:00:00Z', ['a', 'b'], ['c', 'd'], 'A')],
      bonuses: [{ tournamentId: 't1', at: d('2026-05-01T10:00:00Z'), awards: [{ playerId: 'a', points: 10 }] }],
    });
    expect(rating(res, 'a').rating).toBe(1030);
    expect(rating(res, 'a', 's1').rating).toBe(1030);
    expect(res.changes.map((c) => c.seq)).toEqual(res.changes.map((_, i) => i));
    expect(res.changes.at(-1)!.kind).toBe('TOURNAMENT_BONUS');
  });

  it('una temporada con config propia no cambia el histórico', () => {
    const seasons = [{
      id: 's1', startDate: d('2026-01-01'), endDate: d('2026-12-31'), resetMode: 'FULL' as const,
      config: { ...DEFAULT_ELO_CONFIG, initialRating: 1500, calibrationPoints: 50 },
    }];
    const res = computeRatings({ config: DEFAULT_ELO_CONFIG, seasons, matches: [match('2026-05-01', ['a', 'b'], ['c', 'd'], 'A')] });
    expect(rating(res, 'a', 's1').rating).toBe(1550);
    expect(rating(res, 'c', 's1').rating).toBe(1450);
    expect(rating(res, 'a').rating).toBe(1020);
  });

  it('es determinista', () => {
    const ms = [match('2026-01-01', ['a', 'b'], ['c', 'd'], 'A'), match('2026-01-01', ['a', 'c'], ['b', 'd'], 'B')];
    const x = computeRatings({ config: DEFAULT_ELO_CONFIG, seasons: [], matches: ms });
    const y = computeRatings({ config: DEFAULT_ELO_CONFIG, seasons: [], matches: [...ms].reverse() });
    expect(x.changes).toEqual(y.changes);
  });
});
