import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_ELO_CONFIG } from '@padel-elo/shared';
import { createTestApp, resetDb } from '../../test/app';
import { seedDemo } from '../demo/seed-demo';
import type { PrismaService } from '../prisma/prisma.service';

let app: NestFastifyApplication;
let prisma: PrismaService;

beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => app?.close());

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (token: string, method: Method, url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

async function account(name: string) {
  const res = await app.inject({
    method: 'POST', url: '/auth/register',
    payload: { email: `${name.toLowerCase()}@test.com`, password: 'secreta123', name },
  });
  const body = res.json();
  return { token: body.accessToken as string, userId: body.user.id as string };
}

/** Grupo con dueño (ADMIN), un colaborador, un PLAYER y 4 jugadores para armar partidos. */
async function setup() {
  const admin = await account('Ana');
  const collab = await account('Ceci');
  const member = await account('Pepe');
  const group = (await call(admin.token, 'POST', '/groups', { name: 'Martes' })).json();
  await prisma.groupMember.createMany({
    data: [
      { groupId: group.id, userId: collab.userId, role: 'COLLABORATOR' },
      { groupId: group.id, userId: member.userId, role: 'PLAYER' },
    ],
  });
  for (const n of ['Beto', 'Caro', 'Dani']) await call(admin.token, 'POST', `/groups/${group.id}/players`, { displayName: n });
  const players = (await call(admin.token, 'GET', `/groups/${group.id}/players`)).json() as { id: string; displayName: string }[];
  const id = (n: string) => players.find((p) => p.displayName === n)!.id;
  return { admin, collab, member, groupId: group.id as string, id };
}

const matchBody = (id: (n: string) => string, sets = [{ a: 6, b: 3 }, { a: 6, b: 4 }], playedAt = '2026-11-20T23:00:00Z') => ({
  playedAt,
  format: 'BEST_OF_3',
  sets,
  participants: [
    { playerId: id('Ana'), team: 'A' }, { playerId: id('Beto'), team: 'A' },
    { playerId: id('Caro'), team: 'B' }, { playerId: id('Dani'), team: 'B' },
  ],
});


beforeEach(async () => resetDb(prisma));

const cfg = (over: object = {}) => ({ ...DEFAULT_ELO_CONFIG, ...over });
const season = (over: object = {}) => ({ name: 'Noviembre', startDay: '2026-11-01', endDay: '2026-11-30', eloConfig: cfg(), ...over });
const rating = async (token: string, groupId: string, player: string, seasonId?: string) =>
  ((await call(token, 'GET', `/groups/${groupId}/ranking${seasonId ? `?seasonId=${seasonId}` : ''}`)).json().rows as { playerId: string; rating: number }[])
    .find((r) => r.playerId === player)?.rating;

describe('temporadas', () => {
  it('solo un ADMIN las crea; los días se toman en la zona del grupo', async () => {
    const { admin, collab, member, groupId } = await setup();
    const url = `/groups/${groupId}/seasons`;
    expect((await call(collab.token, 'POST', url, season())).statusCode).toBe(403);
    expect((await call(member.token, 'POST', url, season())).statusCode).toBe(403);
    const res = await call(admin.token, 'POST', url, season());
    expect(res.statusCode).toBe(201);
    // Buenos Aires es UTC−3: del 1/11 00:00 al 1/12 00:00 locales.
    expect(res.json()).toMatchObject({
      name: 'Noviembre', startDay: '2026-11-01', endDay: '2026-11-30', resetMode: 'FULL', matchCount: 0,
      startDate: '2026-11-01T03:00:00.000Z', endDate: '2026-12-01T03:00:00.000Z',
    });
    expect((await call(member.token, 'GET', url)).json()).toHaveLength(1);
    expect((await call(member.token, 'GET', `/groups/${groupId}/elo-config`)).json()).toEqual(DEFAULT_ELO_CONFIG);
  });

  it('rechaza fechas al revés y superposiciones; pegadas sí se puede', async () => {
    const { admin, groupId } = await setup();
    const url = `/groups/${groupId}/seasons`;
    expect((await call(admin.token, 'POST', url, season({ startDay: '2026-11-10', endDay: '2026-11-09' }))).statusCode).toBe(400);
    expect((await call(admin.token, 'POST', url, season({ startDay: '2026-11-31' }))).statusCode).toBe(400);
    await call(admin.token, 'POST', url, season());
    const clash = await call(admin.token, 'POST', url, season({ name: 'Dic', startDay: '2026-11-30', endDay: '2026-12-31' }));
    expect(clash.statusCode).toBe(409);
    expect(clash.json().message).toContain('Noviembre');
    expect((await call(admin.token, 'POST', url, season({ name: 'Dic', startDay: '2026-12-01', endDay: '2026-12-31' }))).statusCode).toBe(201);
  });

  it('crear, editar y borrar recalcula; el histórico no cambia', async () => {
    const { admin, groupId, id } = await setup();
    // 20/11 a las 23:30 en Buenos Aires: ya es 21/11 en UTC.
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id, undefined, '2026-11-21T02:30:00Z'));
    const url = `/groups/${groupId}/seasons`;

    // Termina el 19: el partido queda afuera.
    const s = (await call(admin.token, 'POST', url, season({ endDay: '2026-11-19' }))).json();
    expect(s.matchCount).toBe(0);
    expect(await rating(admin.token, groupId, id('Ana'), s.id)).toBeUndefined();

    // Termina el 20 y suma 30 en calibración: el partido entra con la config de la temporada.
    const edited = await call(admin.token, 'PATCH', `${url}/${s.id}`, season({ endDay: '2026-11-20', eloConfig: cfg({ calibrationPoints: 30 }) }));
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ endDay: '2026-11-20', matchCount: 1, eloConfig: { calibrationPoints: 30 } });
    expect(await rating(admin.token, groupId, id('Ana'), s.id)).toBe(1030);
    expect(await rating(admin.token, groupId, id('Ana'))).toBe(1020);

    await call(admin.token, 'DELETE', `${url}/${s.id}`);
    expect((await call(admin.token, 'GET', url)).json()).toEqual([]);
    expect(await prisma.match.count({ where: { seasonId: { not: null } } })).toBe(0);
    expect(await rating(admin.token, groupId, id('Ana'))).toBe(1020);
    expect((await call(admin.token, 'DELETE', `${url}/${s.id}`)).statusCode).toBe(404);
  });

  it('en el demo no se pueden tocar', async () => {
    const { groupId } = await seedDemo(prisma);
    const visitor = (await app.inject({ method: 'POST', url: '/auth/demo' })).json().accessToken as string;
    const [first] = (await call(visitor, 'GET', `/groups/${groupId}/seasons`)).json();
    expect((await call(visitor, 'POST', `/groups/${groupId}/seasons`, season({ startDay: '2030-01-01', endDay: '2030-01-31' }))).statusCode).toBe(403);
    expect((await call(visitor, 'DELETE', `/groups/${groupId}/seasons/${first.id}`)).statusCode).toBe(403);
  }, 120_000);
});
