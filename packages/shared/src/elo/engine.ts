import type { EloConfig } from './config';
import type { RatingChangeKind, SeasonResetMode, Team } from '../enums';

export interface EngineSeason {
  id: string;
  startDate: Date; // inclusivo
  endDate: Date; // exclusivo
  resetMode: SeasonResetMode;
  /** Configuración propia de la temporada. Sin ella se usa la del grupo. */
  config?: EloConfig;
}

export interface EngineMatch {
  id: string;
  playedAt: Date;
  winner: Team;
  games: { a: number; b: number };
  participants: { playerId: string; team: Team; doubleFaults?: number | null }[];
}

export interface EngineBonus {
  tournamentId: string;
  at: Date;
  awards: { playerId: string; points: number }[];
}

export interface EngineRatingChange {
  kind: RatingChangeKind;
  seq: number;
  at: Date;
  matchId: string | null;
  tournamentId: string | null;
  playerId: string;
  seasonId: string | null;
  before: number;
  after: number;
  delta: number;
  expected: number;
  k: number;
  marginMultiplier: number;
  doubleFaultPenalty: number;
}

export interface EngineRating {
  playerId: string;
  seasonId: string | null; // null = histórico
  rating: number;
  gamesPlayed: number;
  wins: number;
}

export interface EngineResult {
  ratings: EngineRating[];
  changes: EngineRatingChange[];
  /** seasonId derivado de cada partido (Match.seasonId). */
  matchSeason: Map<string, string | null>;
}

const HISTORIC = '__historic__';
const round2 = (x: number) => Math.round(x * 100) / 100;

export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + Math.pow(10, (opponent - rating) / 400));
}

export function marginMultiplier(games: { a: number; b: number }, weight: number): number {
  const total = games.a + games.b;
  if (total === 0 || weight === 0) return 1;
  return 1 + (weight * Math.abs(games.a - games.b)) / total;
}

export function findSeason(seasons: EngineSeason[], at: Date): EngineSeason | null {
  const t = at.getTime();
  return seasons.find((s) => s.startDate.getTime() <= t && t < s.endDate.getTime()) ?? null;
}

/**
 * Reproduce la historia completa de un grupo y devuelve ratings y cambios derivados.
 * Determinista: mismo input → mismo output. Cada evento impacta en dos ámbitos:
 * el histórico (seasonId null) y la temporada que contiene su fecha, si hay una.
 */
export function computeRatings(input: {
  config: EloConfig;
  seasons: EngineSeason[];
  matches: EngineMatch[];
  bonuses?: EngineBonus[];
}): EngineResult {
  const { config } = input;
  type Event = { at: Date; order: number; id: string; match?: EngineMatch; bonus?: EngineBonus };
  const events: Event[] = [
    ...input.matches.map((m) => ({ at: m.playedAt, order: 0, id: m.id, match: m })),
    ...(input.bonuses ?? []).map((b) => ({ at: b.at, order: 1, id: b.tournamentId, bonus: b })),
  ].sort((x, y) => x.at.getTime() - y.at.getTime() || x.order - y.order || x.id.localeCompare(y.id));

  const state = new Map<string, Map<string, EngineRating>>(); // ámbito -> jugador -> rating
  const changes: EngineRatingChange[] = [];
  const matchSeason = new Map<string, string | null>();
  let seq = 0;
  /** El histórico usa la config del grupo; cada temporada, la suya si la tiene. */
  const cfgOf = (season: EngineSeason | null): EloConfig => season?.config ?? config;

  const get = (season: EngineSeason | null, playerId: string): EngineRating => {
    const scope = season?.id ?? HISTORIC;
    let byPlayer = state.get(scope);
    if (!byPlayer) state.set(scope, (byPlayer = new Map()));
    let r = byPlayer.get(playerId);
    if (!r) {
      const c = cfgOf(season);
      let start = c.initialRating;
      if (season?.resetMode === 'SOFT') {
        // Hereda la distancia al inicial del histórico, escalada por el factor de la temporada.
        const hist = state.get(HISTORIC)?.get(playerId)?.rating ?? config.initialRating;
        start = c.initialRating + (hist - config.initialRating) * c.softResetFactor;
      }
      r = { playerId, seasonId: season?.id ?? null, rating: round2(start), gamesPlayed: 0, wins: 0 };
      byPlayer.set(playerId, r);
    }
    return r;
  };

  for (const ev of events) {
    const season = findSeason(input.seasons, ev.at);
    // La temporada va primero: un reset SOFT toma el histórico ANTERIOR a este evento.
    const scopes: (EngineSeason | null)[] = season ? [season, null] : [null];

    if (ev.match) {
      const m = ev.match;
      matchSeason.set(m.id, season?.id ?? null);
      for (const s of scopes) {
        const c = cfgOf(s);
        const mult = marginMultiplier(m.games, c.marginWeight);
        const rows = m.participants.map((p) => ({ p, r: get(s, p.playerId) }));
        const teamAvg = (t: Team) => {
          const xs = rows.filter((x) => x.p.team === t);
          return xs.reduce((acc, x) => acc + x.r.rating, 0) / xs.length;
        };
        const teamRating = { A: teamAvg('A'), B: teamAvg('B') };

        // Calcular los 4 deltas con los ratings "before" y recién después aplicarlos.
        const pending = rows.map(({ p, r }) => {
          const other: Team = p.team === 'A' ? 'B' : 'A';
          const expected = expectedScore(teamRating[p.team], teamRating[other]);
          const won = p.team === m.winner;
          let delta: number;
          let k = 0;
          let usedMult = 1;
          let dfPenalty = 0;
          if (r.gamesPlayed < c.calibrationMatches) {
            delta = won ? c.calibrationPoints : -c.calibrationPoints;
          } else {
            k = c.kFactor;
            usedMult = mult;
            dfPenalty = Math.min((p.doubleFaults ?? 0) * c.doubleFaultPenalty, c.maxDoubleFaultPenalty);
            delta = k * mult * ((won ? 1 : 0) - expected) - dfPenalty;
          }
          return { r, won, expected, k, usedMult, dfPenalty, delta: round2(delta) };
        });

        for (const x of pending) {
          const before = x.r.rating;
          x.r.rating = round2(before + x.delta);
          x.r.gamesPlayed++;
          if (x.won) x.r.wins++;
          changes.push({
            kind: 'MATCH', seq: seq++, at: m.playedAt, matchId: m.id, tournamentId: null,
            playerId: x.r.playerId, seasonId: s?.id ?? null, before, after: x.r.rating, delta: x.delta,
            expected: Math.round(x.expected * 10000) / 10000, k: x.k,
            marginMultiplier: round2(x.usedMult), doubleFaultPenalty: round2(x.dfPenalty),
          });
        }
      }
    } else if (ev.bonus) {
      for (const s of scopes) {
        for (const a of ev.bonus.awards) {
          const r = get(s, a.playerId);
          const before = r.rating;
          r.rating = round2(before + a.points);
          changes.push({
            kind: 'TOURNAMENT_BONUS', seq: seq++, at: ev.at, matchId: null, tournamentId: ev.bonus.tournamentId,
            playerId: a.playerId, seasonId: s?.id ?? null, before, after: r.rating, delta: a.points,
            expected: 0, k: 0, marginMultiplier: 1, doubleFaultPenalty: 0,
          });
        }
      }
    }
  }

  const ratings: EngineRating[] = [];
  for (const byPlayer of state.values()) ratings.push(...byPlayer.values());
  return { ratings, changes, matchSeason };
}
