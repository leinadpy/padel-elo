/**
 * Días de calendario ("YYYY-MM-DD") en la zona horaria del grupo.
 * Una temporada va de las 00:00 de su primer día a las 00:00 del día siguiente al último, en esa zona.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDay(day: string): boolean {
  const m = DAY.exec(day);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === day;
}

/** Suma días a un día de calendario (sin horas, así no lo afecta el horario de verano). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Día de calendario en `timeZone` del instante `at`. */
export function dayInZone(at: Date, timeZone: string): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Minutos que `timeZone` está adelantada respecto de UTC en el instante `at`. */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** Instante de las 00:00 de `day` en `timeZone`. */
export function startOfDayInZone(day: string, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let at = new Date(guess - offsetMinutes(new Date(guess), timeZone) * 60_000);
  // Si el offset cambió entre la suposición y el resultado (horario de verano), corregir una vez.
  const again = offsetMinutes(at, timeZone);
  at = new Date(guess - again * 60_000);
  return at;
}
