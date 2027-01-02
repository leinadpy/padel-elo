import { z } from 'zod';

/** Una cancha o club donde juega el grupo. */
export const VenueInput = z.object({
  name: z.string().trim().min(1, 'Falta el nombre').max(60, 'Máximo 60 caracteres'),
  address: z
    .string()
    .trim()
    .max(120, 'Máximo 120 caracteres')
    .nullish()
    .transform((s) => s || null),
});
export type VenueInput = z.infer<typeof VenueInput>;

export interface VenueSummary {
  id: string;
  name: string;
  address: string | null;
  matchCount: number;
}
