import type { EloConfig } from './elo/config';
import type { GroupRole, SeasonResetMode } from './enums';

/** Respuestas de la API compartidas con la app. */

export interface GroupSummary {
  id: string;
  name: string;
  description: string | null;
  isDemo: boolean;
  /** Zona horaria IANA del grupo. */
  timezone: string;
  role: GroupRole;
  /** Soy el dueño: puedo borrar el grupo. */
  isOwner: boolean;
  memberCount: number;
  /** Código para unirse; solo lo ve un ADMIN (null en el demo). */
  inviteCode: string | null;
  /** Jugador vinculado a mi cuenta en este grupo. */
  myPlayerId: string | null;
  /** Reclamos esperando aprobación; solo se cuentan para un ADMIN. */
  pendingClaims: number;
}

export interface SeasonSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  /** Primer y último día incluidos, en la zona del grupo (YYYY-MM-DD). */
  startDay: string;
  endDay: string;
  resetMode: SeasonResetMode;
  /** La fecha actual cae dentro de la temporada. */
  current: boolean;
  eloConfig: EloConfig;
  matchCount: number;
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

export interface PlayerSummary {
  id: string;
  displayName: string;
  side: 'DRIVE' | 'REVES' | 'BOTH';
  active: boolean;
  /** Ya está vinculado a una cuenta. */
  hasAccount: boolean;
  /** Tiene una invitación vigente sin aceptar. */
  invitePending: boolean;
}

export interface MatchPlayer {
  playerId: string;
  displayName: string;
  /** Cambio en el ELO histórico por este partido; null si todavía no se recalculó. */
  delta: number | null;
}

export interface MatchSummary {
  id: string;
  playedAt: string;
  format: 'BEST_OF_3' | 'ONE_SET';
  sets: { a: number; b: number; tiebreak?: { a: number; b: number } }[];
  winner: 'A' | 'B';
  teamA: MatchPlayer[];
  teamB: MatchPlayer[];
  seasonId: string | null;
  /** Partido de torneo: se edita desde el cuadro, no desde /matches. */
  tournamentId: string | null;
  venue: { id: string; name: string } | null;
}

export interface PlayerStanding {
  /** null = histórico. */
  seasonId: string | null;
  name: string;
  current: boolean;
  rating: number;
  /** Puesto entre los jugadores activos; null si está dado de baja. */
  position: number | null;
  gamesPlayed: number;
  wins: number;
}

export interface PlayerHistoryItem {
  kind: 'MATCH' | 'TOURNAMENT_BONUS';
  at: string;
  /** Cambio en el histórico, redondeado. */
  delta: number;
  rating: number;
  matchId: string | null;
  won: boolean | null;
  partner: string | null;
  rivals: string[];
  sets: { a: number; b: number; tiebreak?: { a: number; b: number } }[] | null;
  /** Sets vistos desde este jugador: su pareja primero. */
  mySide: 'A' | 'B' | null;
  tournamentName: string | null;
}

export interface PlayerProfile {
  player: PlayerSummary;
  /** Histórico primero, después las temporadas de la más nueva a la más vieja. */
  standings: PlayerStanding[];
  /** Últimos cambios del histórico, del más nuevo al más viejo. */
  history: PlayerHistoryItem[];
}
