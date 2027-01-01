import { describe, expect, it } from 'vitest';
import { addDays, dayInZone, isValidDay, startOfDayInZone } from './dates';
import { SeasonInput, suggestSeasonName } from './seasons';
import { DEFAULT_ELO_CONFIG } from './elo/config';

describe('días en la zona del grupo', () => {
  it('valida y suma días de calendario', () => {
    expect(isValidDay('2027-02-28')).toBe(true);
    expect(isValidDay('2027-02-29')).toBe(false);
    expect(isValidDay('27-2-1')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('las 00:00 de Buenos Aires son las 03:00 UTC', () => {
    expect(startOfDayInZone('2027-01-01', 'America/Argentina/Buenos_Aires').toISOString()).toBe('2027-01-01T03:00:00.000Z');
    expect(dayInZone(new Date('2027-01-01T02:59:00Z'), 'America/Argentina/Buenos_Aires')).toBe('2026-12-31');
  });

  it('respeta el horario de verano', () => {
    // Madrid: UTC+1 en invierno, UTC+2 en verano.
    expect(startOfDayInZone('2027-01-15', 'Europe/Madrid').toISOString()).toBe('2027-01-14T23:00:00.000Z');
    expect(startOfDayInZone('2027-07-15', 'Europe/Madrid').toISOString()).toBe('2027-07-14T22:00:00.000Z');
    // Día del cambio: la medianoche sigue en horario de invierno.
    expect(startOfDayInZone('2027-03-28', 'Europe/Madrid').toISOString()).toBe('2027-03-27T23:00:00.000Z');
    expect(dayInZone(startOfDayInZone('2027-10-31', 'Europe/Madrid'), 'Europe/Madrid')).toBe('2027-10-31');
  });
});

describe('temporadas', () => {
  it('sugiere el nombre por meses', () => {
    expect(suggestSeasonName('2027-01-01', '2027-02-28')).toBe('Enero – Febrero');
    expect(suggestSeasonName('2027-03-01', '2027-03-31')).toBe('Marzo');
  });

  it('rechaza una temporada que termina antes de empezar', () => {
    const base = { name: 'X', eloConfig: DEFAULT_ELO_CONFIG };
    expect(SeasonInput.safeParse({ ...base, startDay: '2027-02-01', endDay: '2027-01-31' }).success).toBe(false);
    expect(SeasonInput.safeParse({ ...base, startDay: '2027-02-01', endDay: '2027-02-01' }).data?.resetMode).toBe('FULL');
  });
});
