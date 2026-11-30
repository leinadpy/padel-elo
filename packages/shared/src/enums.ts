import { z } from 'zod';

export const GroupRole = z.enum(['ADMIN', 'COLLABORATOR', 'PLAYER']);
export const PlayerSide = z.enum(['DRIVE', 'REVES', 'BOTH']);
export const CourtSide = z.enum(['DRIVE', 'REVES']);
export const Team = z.enum(['A', 'B']);
export const MatchFormat = z.enum(['BEST_OF_3', 'ONE_SET']);
export const SeasonResetMode = z.enum(['FULL', 'SOFT']);
export const RatingChangeKind = z.enum(['MATCH', 'TOURNAMENT_BONUS']);
export const TournamentStatus = z.enum(['DRAFT', 'IN_PROGRESS', 'FINISHED', 'CANCELLED']);
export const PairingMode = z.enum(['RANDOM', 'BALANCED', 'MANUAL']);
export const RefreshRevokedReason = z.enum(['ROTATED', 'LOGOUT', 'REUSE']);

export type GroupRole = z.infer<typeof GroupRole>;
export type PlayerSide = z.infer<typeof PlayerSide>;
export type CourtSide = z.infer<typeof CourtSide>;
export type Team = z.infer<typeof Team>;
export type MatchFormat = z.infer<typeof MatchFormat>;
export type SeasonResetMode = z.infer<typeof SeasonResetMode>;
export type RatingChangeKind = z.infer<typeof RatingChangeKind>;
export type TournamentStatus = z.infer<typeof TournamentStatus>;
export type PairingMode = z.infer<typeof PairingMode>;
export const PlayerClaimStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']);
export type PlayerClaimStatus = z.infer<typeof PlayerClaimStatus>;
