import { z } from 'zod';

/**
 * Configuración del ELO por grupo (columna Group.eloConfig). Ver ELO.md §6.
 * Los valores de calibración originales se perdieron: estos son los propuestos al reconstruir.
 */
export const EloConfig = z.object({
  /** Rating con el que arranca todo jugador (histórico y en temporada FULL). */
  initialRating: z.number().default(1000),
  /** Partidos de calibración: los primeros N partidos de cada ámbito suman/restan un valor fijo. */
  calibrationMatches: z.number().int().min(0).default(5),
  /** Puntos fijos por partido de calibración: +X al ganar, −X al perder. */
  calibrationPoints: z.number().min(0).default(20),
  /** Factor K una vez terminada la calibración. */
  kFactor: z.number().positive().default(24),
  /** Peso del margen de games: multiplicador = 1 + marginWeight · |gA − gB| / (gA + gB). 0 lo desactiva. */
  marginWeight: z.number().min(0).max(2).default(0.5),
  /** Puntos que se restan por cada doble falta registrada (fuera de calibración). 0 lo desactiva. */
  doubleFaultPenalty: z.number().min(0).default(0.5),
  /** Tope de la penalización por dobles faltas en un partido. */
  maxDoubleFaultPenalty: z.number().min(0).default(3),
  /** Reset SOFT: rating inicial de temporada = inicial + (histórico − inicial) · softResetFactor. */
  softResetFactor: z.number().min(0).max(1).default(0.5),
});
export type EloConfig = z.infer<typeof EloConfig>;

export const DEFAULT_ELO_CONFIG: EloConfig = EloConfig.parse({});

/** Acepta el JSON guardado (posiblemente parcial) y completa con defaults. */
export function parseEloConfig(raw: unknown): EloConfig {
  return EloConfig.parse(raw ?? {});
}
