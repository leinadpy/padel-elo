import { z } from 'zod';
import { PlayerSide } from './enums';
import { EloConfig } from './elo/config';

export const CreateGroupInput = z.object({
  name: z.string().trim().min(1, 'Falta el nombre').max(60, 'Máximo 60 caracteres'),
  description: z.string().trim().max(200).optional(),
  /** Zona horaria IANA. Define en qué día cae un partido y cuándo arranca una temporada. */
  timezone: z.string().trim().min(1).max(64).default('America/Argentina/Buenos_Aires'),
});
export type CreateGroupInput = z.infer<typeof CreateGroupInput>;

export const CreatePlayerInput = z.object({
  displayName: z.string().trim().min(1, 'Falta el nombre').max(40, 'Máximo 40 caracteres'),
  side: PlayerSide.default('BOTH'),
});
export type CreatePlayerInput = z.infer<typeof CreatePlayerInput>;

/** Ajustes del grupo (solo ADMIN). Cambiar la zona horaria mantiene los días de cada temporada. */
export const UpdateGroupInput = z.object({
  name: CreateGroupInput.shape.name,
  description: z.string().trim().max(200).nullable(),
  timezone: z.string().trim().min(1).max(64),
});
export type UpdateGroupInput = z.infer<typeof UpdateGroupInput>;

export const UpdateGroupEloInput = z.object({
  eloConfig: EloConfig,
  /** También a las temporadas que tenían los mismos valores que el grupo. */
  applyToSeasons: z.boolean().default(false),
});
export type UpdateGroupEloInput = z.infer<typeof UpdateGroupEloInput>;

/** Zonas sugeridas en la app; la API acepta cualquier zona IANA. */
export const COMMON_TIMEZONES: { id: string; label: string }[] = [
  { id: 'America/Argentina/Buenos_Aires', label: 'Argentina' },
  { id: 'America/Montevideo', label: 'Uruguay' },
  { id: 'America/Asuncion', label: 'Paraguay' },
  { id: 'America/Santiago', label: 'Chile' },
  { id: 'America/Sao_Paulo', label: 'Brasil (São Paulo)' },
  { id: 'America/La_Paz', label: 'Bolivia' },
  { id: 'America/Lima', label: 'Perú' },
  { id: 'America/Bogota', label: 'Colombia' },
  { id: 'America/Guayaquil', label: 'Ecuador' },
  { id: 'America/Caracas', label: 'Venezuela' },
  { id: 'America/Mexico_City', label: 'México' },
  { id: 'Europe/Madrid', label: 'España' },
];

/** Editar un jugador (ADMIN o COLLABORATOR). `active: false` lo da de baja sin borrar su historia. */
export const UpdatePlayerInput = z.object({
  displayName: CreatePlayerInput.shape.displayName.optional(),
  side: PlayerSide.optional(),
  active: z.boolean().optional(),
});
export type UpdatePlayerInput = z.infer<typeof UpdatePlayerInput>;
