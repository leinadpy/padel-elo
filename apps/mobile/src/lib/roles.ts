import type { GroupRole } from '@padel-elo/shared';

export const ROLE_LABEL: Record<GroupRole, string> = { ADMIN: 'Admin', COLLABORATOR: 'Colaborador', PLAYER: 'Jugador' };

/** Qué puede hacer cada rol, en una línea (ROLES.md §1). */
export const ROLE_HINT: Record<GroupRole, string> = {
  ADMIN: 'Todo: partidos, temporadas, miembros e invitaciones.',
  COLLABORATOR: 'Carga partidos y jugadores, y arma torneos.',
  PLAYER: 'Ve el ranking y los partidos.',
};
