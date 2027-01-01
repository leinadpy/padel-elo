import type { EloConfig, SeasonResetMode } from '@padel-elo/shared';

export const RESET_LABEL: Record<SeasonResetMode, string> = {
  FULL: 'Todos arrancan del puntaje inicial',
  SOFT: 'Cada uno arranca con parte de su histórico',
};

export const RESET_HINT: Record<SeasonResetMode, string> = {
  FULL: 'Borrón y cuenta nueva: la temporada no mira el histórico.',
  SOFT: 'Quien viene bien en el histórico arranca un poco más arriba.',
};

/** Etiqueta y ayuda de cada valor del ELO (ELO.md §6). `basic` se muestra sin abrir "Más ajustes". */
export const ELO_FIELDS: { key: keyof EloConfig; label: string; hint?: string; basic?: boolean; decimal?: boolean; softOnly?: boolean }[] = [
  { key: 'initialRating', label: 'Puntaje inicial', basic: true },
  { key: 'calibrationMatches', label: 'Partidos de calibración', hint: 'Los primeros partidos de cada jugador suman o restan un valor fijo.', basic: true },
  { key: 'calibrationPoints', label: 'Puntos por partido de calibración', basic: true },
  { key: 'kFactor', label: 'Factor K', hint: 'Cuánto se mueve el ELO después de calibrar.', basic: true },
  { key: 'softResetFactor', label: 'Cuánto del histórico se hereda (0 a 1)', hint: '0,5 = arranca a mitad de camino entre el inicial y su histórico.', basic: true, decimal: true, softOnly: true },
  { key: 'marginWeight', label: 'Peso del margen de games (0 a 2)', hint: '0 = ganar 6-0 o 7-6 da lo mismo.', decimal: true },
  { key: 'doubleFaultPenalty', label: 'Puntos que resta cada doble falta', decimal: true },
  { key: 'maxDoubleFaultPenalty', label: 'Tope de la resta por partido', decimal: true },
];
