import { z } from 'zod';
import { isValidDay } from './dates';
import { EloConfig } from './elo/config';
import { SeasonResetMode } from './enums';

const Day = z.string().refine(isValidDay, 'Fecha inválida');

/**
 * Alta o edición de una temporada. Los días son de calendario en la zona del grupo y
 * `endDay` es el último día incluido.
 */
export const SeasonInput = z
  .object({
    name: z.string().trim().min(1, 'Falta el nombre').max(40, 'Máximo 40 caracteres'),
    startDay: Day,
    endDay: Day,
    resetMode: SeasonResetMode.default('FULL'),
    eloConfig: EloConfig,
  })
  .refine((s) => s.endDay >= s.startDay, { message: 'La temporada termina antes de empezar', path: ['endDay'] });
export type SeasonInput = z.infer<typeof SeasonInput>;

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Nombre sugerido: "Enero – Febrero", "Marzo" o "Diciembre – Enero". */
export function suggestSeasonName(startDay: string, endDay: string): string {
  const a = MONTHS[Number(startDay.slice(5, 7)) - 1];
  const b = MONTHS[Number(endDay.slice(5, 7)) - 1];
  const sameMonth = startDay.slice(0, 7) === endDay.slice(0, 7);
  return sameMonth ? a : `${a} – ${b}`;
}
