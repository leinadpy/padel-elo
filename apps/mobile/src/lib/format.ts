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
