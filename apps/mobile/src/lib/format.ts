import type { MatchSummary } from '@padel-elo/shared';

/** "6-4 3-6 7-6(5)": el tie-break entre paréntesis muestra los puntos del que perdió el set. */
export function formatSets(sets: MatchSummary['sets']): string {
  return sets
    .map((s) => {
      const tb = s.tiebreak ? `(${Math.min(s.tiebreak.a, s.tiebreak.b)})` : '';
      return `${s.a}-${s.b}${tb}`;
    })
    .join('  ');
}

/** "Hoy", "Ayer" o "jue 20 nov". */
export function formatDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d
    .toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
    .replace(/\./g, '')
    .replace(',', '');
}

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

const asLocal = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const short = (day: string, withYear: boolean) =>
  asLocal(day)
    .toLocaleDateString('es-AR', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) })
    .replace(/\./g, '')
    .replace(/ de /g, ' '); // Android escribe "1 de dic de 2026"

/** "sáb 1 nov 2026" para un día de calendario (YYYY-MM-DD). */
export const formatCalendarDay = (day: string) =>
  asLocal(day)
    .toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .replace(/\./g, '')
    .replace(',', '');

/** "1 nov – 31 dic 2026", o con los dos años si cambia. */
export function formatDayRange(startDay: string, endDay: string): string {
  const sameYear = startDay.slice(0, 4) === endDay.slice(0, 4);
  return `${short(startDay, !sameYear)} – ${short(endDay, true)}`;
}

/** Hoy en el calendario del teléfono, como YYYY-MM-DD. */
export function today(): string {
  return dateToDay(new Date());
}

export const dayToDate = asLocal;
export const dateToDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
