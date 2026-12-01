import type { GroupRole, SeasonResetMode } from './enums';

/** Respuestas de la API compartidas con la app. */

export interface GroupSummary {
  id: string;
  name: string;
  description: string | null;
  isDemo: boolean;
  role: GroupRole;
  memberCount: number;
}

export interface SeasonSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  resetMode: SeasonResetMode;
  /** La fecha actual cae dentro de la temporada. */
  current: boolean;
}

export interface RankingRow {
  position: number;
  playerId: string;
  displayName: string;
  rating: number;
  gamesPlayed: number;
  wins: number;
  /** Delta del último cambio en este ámbito (partido o bonus), redondeado. */
  lastDelta: number | null;
  /** Es el jugador vinculado al usuario que consulta. */
  mine: boolean;
}

export interface RankingResponse {
  /** null = histórico. */
  seasonId: string | null;
  rows: RankingRow[];
}
