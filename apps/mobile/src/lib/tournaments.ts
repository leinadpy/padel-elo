import type { PairingMode, TournamentPairView, TournamentStatus } from '@padel-elo/shared';

export const STATUS_LABEL: Record<TournamentStatus, string> = {
  DRAFT: 'Inscripción',
  IN_PROGRESS: 'En juego',
  FINISHED: 'Terminado',
  CANCELLED: 'Cancelado',
};

export const PAIRING_LABEL: Record<PairingMode, string> = {
  BALANCED: 'Parejas equilibradas',
  RANDOM: 'Al azar',
  MANUAL: 'Las armo yo',
};

export const PAIRING_HINT: Record<PairingMode, string> = {
  BALANCED: 'El mejor del ranking con el peor, el segundo con el anteúltimo…',
  RANDOM: 'Parejas y cruces por sorteo.',
  MANUAL: 'Elegís quién juega con quién. Los cruces salen del ELO de cada pareja.',
};

export const pairName = (p: TournamentPairView | undefined) => (p ? p.players.map((x) => x.displayName).join(' y ') : 'A definir');
