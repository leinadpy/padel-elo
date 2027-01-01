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

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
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
const seasonBody = (over: object = {}) => ({ name: 'Noviembre', startDay: '2026-11-01', endDay: '2026-11-30', eloConfig: cfg(), ...over });
const settings = (over: object = {}) => ({ name: 'Martes', description: null, timezone: 'America/Argentina/Buenos_Aires', ...over });
const rating = async (token: string, groupId: string, player: string, seasonId?: string) =>
  ((await call(token, 'GET', `/groups/${groupId}/ranking${seasonId ? `?seasonId=${seasonId}` : ''}`)).json().rows as { playerId: string; rating: number }[])
    .find((r) => r.playerId === player)?.rating;

describe('ajustes del grupo', () => {
  it('solo un ADMIN cambia nombre, descripción y zona horaria', async () => {
    const { admin, collab, groupId } = await setup();
    expect((await call(collab.token, 'PATCH', `/groups/${groupId}`, settings({ name: 'X' }))).statusCode).toBe(403);
    expect((await call(admin.token, 'PATCH', `/groups/${groupId}`, settings({ timezone: 'Marte/Olympus' }))).statusCode).toBe(400);
    const res = await call(admin.token, 'PATCH', `/groups/${groupId}`, settings({ name: 'Jueves', description: 'En el club' }));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Jueves', description: 'En el club', timezone: 'America/Argentina/Buenos_Aires', isOwner: true });
    const seen = ((await call(collab.token, 'GET', '/groups')).json() as { id: string }[]).find((g) => g.id === groupId);
    expect(seen).toMatchObject({ name: 'Jueves', isOwner: false });
  });

  it('al cambiar la zona, las temporadas conservan sus días y se recalcula', async () => {
    const { admin, groupId, id } = await setup();
    // 30/11 a las 22:00 en Buenos Aires = 1/12 a las 02:00 en Madrid.
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id, undefined, '2026-12-01T01:00:00Z'));
    const s = (await call(admin.token, 'POST', `/groups/${groupId}/seasons`, seasonBody())).json();
    expect(s.matchCount).toBe(1);
    await call(admin.token, 'PATCH', `/groups/${groupId}`, settings({ timezone: 'Europe/Madrid' }));
    const [after] = (await call(admin.token, 'GET', `/groups/${groupId}/seasons`)).json();
    expect(after).toMatchObject({ startDay: '2026-11-01', endDay: '2026-11-30', startDate: '2026-10-31T23:00:00.000Z', matchCount: 0 });
    expect(await rating(admin.token, groupId, id('Ana'), s.id)).toBeUndefined();
    expect(await rating(admin.token, groupId, id('Ana'))).toBe(1020);
  });

  it('el ELO del histórico se cambia y, si se pide, arrastra a las temporadas con los mismos valores', async () => {
    const { admin, collab, groupId, id } = await setup();
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id));
    const same = (await call(admin.token, 'POST', `/groups/${groupId}/seasons`, seasonBody())).json();
    const own = (await call(admin.token, 'POST', `/groups/${groupId}/seasons`, seasonBody({ name: 'Dic', startDay: '2026-12-01', endDay: '2026-12-31', eloConfig: cfg({ kFactor: 40 }) }))).json();
    const body = { eloConfig: cfg({ calibrationPoints: 30 }), applyToSeasons: true };
    expect((await call(collab.token, 'PUT', `/groups/${groupId}/elo-config`, body)).statusCode).toBe(403);
    expect((await call(admin.token, 'PUT', `/groups/${groupId}/elo-config`, body)).statusCode).toBe(200);
    expect((await call(admin.token, 'GET', `/groups/${groupId}/elo-config`)).json().calibrationPoints).toBe(30);
    expect(await rating(admin.token, groupId, id('Ana'))).toBe(1030);
    expect(await rating(admin.token, groupId, id('Ana'), same.id)).toBe(1030);
    const list = (await call(admin.token, 'GET', `/groups/${groupId}/seasons`)).json() as { id: string; eloConfig: { kFactor: number; calibrationPoints: number } }[];
    expect(list.find((s) => s.id === own.id)!.eloConfig).toMatchObject({ kFactor: 40, calibrationPoints: 20 });

    // Sin applyToSeasons, las temporadas no se tocan.
    await call(admin.token, 'PUT', `/groups/${groupId}/elo-config`, { eloConfig: cfg(), applyToSeasons: false });
    expect(await rating(admin.token, groupId, id('Ana'))).toBe(1020);
    expect(await rating(admin.token, groupId, id('Ana'), same.id)).toBe(1030);
  });

  it('solo el dueño borra el grupo, y el demo no se borra', async () => {
    const { admin, collab, groupId, id } = await setup();
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id));
    await prisma.groupMember.updateMany({ where: { userId: collab.userId }, data: { role: 'ADMIN' } });
    expect((await call(collab.token, 'DELETE', `/groups/${groupId}`)).statusCode).toBe(403);
    expect((await call(admin.token, 'DELETE', `/groups/${groupId}`)).statusCode).toBe(204);
    expect((await call(admin.token, 'GET', '/groups')).json()).toEqual([]);
    expect(await prisma.match.count()).toBe(0);

    const demo = await seedDemo(prisma);
    const visitor = (await app.inject({ method: 'POST', url: '/auth/demo' })).json().accessToken as string;
    expect((await call(visitor, 'DELETE', `/groups/${demo.groupId}`)).statusCode).toBe(403);
    expect((await call(visitor, 'PATCH', `/groups/${demo.groupId}`, settings())).statusCode).toBe(403);
  }, 120_000);
});
