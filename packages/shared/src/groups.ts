import { z } from 'zod';
import { PlayerSide } from './enums';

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
