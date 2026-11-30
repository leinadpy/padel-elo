import type { GroupRole } from './enums';

/**
 * Qué puede hacer cada rol dentro de un grupo (ROLES.md).
 * Fuente única: la usan los guards de la API y la app para mostrar u ocultar acciones.
 */
export const PERMISSIONS = {
  'group.view': ['ADMIN', 'COLLABORATOR', 'PLAYER'],
  'match.write': ['ADMIN', 'COLLABORATOR'],
  'player.create': ['ADMIN', 'COLLABORATOR'],
  'player.edit': ['ADMIN', 'COLLABORATOR'],
  'tournament.manage': ['ADMIN', 'COLLABORATOR'],
  'venue.manage': ['ADMIN', 'COLLABORATOR'],
  'season.manage': ['ADMIN'], // crear, editar fechas y su eloConfig
  'group.eloConfig': ['ADMIN'],
  'group.settings': ['ADMIN'], // nombre, zona horaria, código de invitación
  'member.manage': ['ADMIN'], // roles y expulsiones
  'player.invite': ['ADMIN'], // invitar a alguien a ocupar un jugador
  'player.claim.decide': ['ADMIN'], // aprobar o rechazar reclamos
  'player.claim.request': ['PLAYER', 'COLLABORATOR', 'ADMIN'], // solo si todavía no tiene jugador
} as const satisfies Record<string, readonly GroupRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: GroupRole | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly GroupRole[]).includes(role);
}

/** Acciones reservadas al dueño del grupo, por encima de cualquier rol. */
export const OWNER_ONLY = ['group.delete', 'group.transferOwnership'] as const;
