import { describe, expect, it } from 'vitest';
import { JoinGroupInput, parseJoinInput } from './invites';

const TOKEN = 'Xy3_kd-9aZ01qwertyuiopASDFGHJKL0123456789a';

describe('parseJoinInput', () => {
  it('reconoce el código del grupo, sin importar mayúsculas, espacios ni guiones', () => {
    expect(parseJoinInput('demo2026')).toEqual({ kind: 'code', code: 'DEMO2026' });
    expect(parseJoinInput(' abcd-2345 ')).toEqual({ kind: 'code', code: 'ABCD2345' });
  });

  it('saca el token de un link de invitación o lo toma suelto', () => {
    expect(parseJoinInput(`Sumate a Padel ELO: padelelo://invite/${TOKEN}`)).toEqual({ kind: 'invite', token: TOKEN });
    expect(parseJoinInput(TOKEN)).toEqual({ kind: 'invite', token: TOKEN });
  });

  it('devuelve null para cualquier otra cosa', () => {
    expect(parseJoinInput('')).toBeNull();
    expect(parseJoinInput('ABC')).toBeNull();
    expect(parseJoinInput('hola che')).toBeNull();
  });

  it('JoinGroupInput normaliza el código', () => {
    expect(JoinGroupInput.parse({ code: 'abcd 2345' })).toEqual({ code: 'ABCD2345' });
    expect(JoinGroupInput.safeParse({ code: 'abc' }).success).toBe(false);
  });
});
