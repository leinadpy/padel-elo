import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import type { PrismaService } from '../prisma/prisma.service';

let app: NestFastifyApplication;
let prisma: PrismaService;

beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => app?.close());
beforeEach(async () => resetDb(prisma));

const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
const register = () => post('/auth/register', { email: 'Ana@Mail.com ', password: 'secreta123', name: 'Ana' });

describe('auth', () => {
  it('registra, normaliza el email y no guarda la contraseña en claro', async () => {
    const res = await register();
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user.email).toBe('ana@mail.com');
    expect(body.accessToken).toBeTruthy();
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'ana@mail.com' } });
    expect(u.passwordHash).not.toContain('secreta123');
  });

  it('rechaza email repetido (409) y datos inválidos (400)', async () => {
    await register();
    expect((await register()).statusCode).toBe(409);
    expect((await post('/auth/register', { email: 'x', password: '1', name: '' })).statusCode).toBe(400);
  });

  it('login correcto e incorrecto', async () => {
    await register();
    expect((await post('/auth/login', { email: 'ana@mail.com', password: 'secreta123' })).statusCode).toBe(200);
    expect((await post('/auth/login', { email: 'ana@mail.com', password: 'otra-cosa' })).statusCode).toBe(401);
    expect((await post('/auth/login', { email: 'nadie@mail.com', password: 'otra-cosa' })).statusCode).toBe(401);
  });

  it('/auth/me exige token', async () => {
    const { accessToken } = (await register()).json();
    expect((await app.inject({ method: 'GET', url: '/auth/me' })).statusCode).toBe(401);
    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: `Bearer ${accessToken}` } });
    expect(me.json().name).toBe('Ana');
  });

  it('rota el refresh token', async () => {
    const { refreshToken: r1 } = (await register()).json();
    const res = await post('/auth/refresh', { refreshToken: r1 });
    expect(res.statusCode).toBe(200);
    expect(res.json().refreshToken).not.toBe(r1);
  });

  it('detecta reuso: revoca todas las sesiones', async () => {
    const { refreshToken: r1 } = (await register()).json();
    const r2 = (await post('/auth/refresh', { refreshToken: r1 })).json().refreshToken;
    expect((await post('/auth/refresh', { refreshToken: r1 })).statusCode).toBe(401); // reuso
    expect((await post('/auth/refresh', { refreshToken: r2 })).statusCode).toBe(401); // r2 también cayó
    const reuse = await prisma.refreshToken.count({ where: { revokedReason: 'REUSE' } });
    expect(reuse).toBe(1);
  });

  it('logout invalida el refresh token sin disparar reuso', async () => {
    const { refreshToken } = (await register()).json();
    expect((await post('/auth/logout', { refreshToken })).statusCode).toBe(204);
    expect((await post('/auth/refresh', { refreshToken })).statusCode).toBe(401);
    expect(await prisma.refreshToken.count({ where: { revokedReason: 'REUSE' } })).toBe(0);
  });
});
