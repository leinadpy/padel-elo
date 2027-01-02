import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import type { PrismaService } from '../prisma/prisma.service';

let app: NestFastifyApplication;
let prisma: PrismaService;

beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => app?.close());
beforeEach(async () => resetDb(prisma));

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (token: string, method: Method, url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

async function account(name: string) {
  const res = await app.inject({
    method: 'POST', url: '/auth/register',
    payload: { email: `${name.toLowerCase()}@test.com`, password: 'secreta123', name },
  });
  return { token: res.json().accessToken as string, userId: res.json().user.id as string };
}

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

describe('canchas', () => {
  it('admin y colaborador las gestionan; un PLAYER solo las ve', async () => {
    const { admin, collab, member, groupId } = await setup();
    const base = `/groups/${groupId}/venues`;
    const a = await call(collab.token, 'POST', base, { name: 'Club Norte', address: 'Av. Siempre Viva 742' });
    expect(a.statusCode).toBe(201);
    expect(a.json()).toMatchObject({ name: 'Club Norte', address: 'Av. Siempre Viva 742', matchCount: 0 });
    expect((await call(member.token, 'POST', base, { name: 'Otra' })).statusCode).toBe(403);
    expect((await call(admin.token, 'POST', base, { name: 'club norte' })).statusCode).toBe(409);

    const edited = await call(admin.token, 'PATCH', `${base}/${a.json().id}`, { name: 'Club Norte', address: '' });
    expect(edited.json().address).toBeNull();
    const list = await call(member.token, 'GET', base);
    expect(list.json()).toHaveLength(1);
  });

  it('el partido guarda la cancha; borrarla lo deja sin cancha', async () => {
    const { admin, groupId, id } = await setup();
    const venue = (await call(admin.token, 'POST', `/groups/${groupId}/venues`, { name: 'Parque' })).json();
    const body = {
      playedAt: '2026-11-20T23:00:00Z', format: 'ONE_SET', sets: [{ a: 6, b: 2 }], venueId: venue.id,
      participants: [
        { playerId: id('Ana'), team: 'A' }, { playerId: id('Beto'), team: 'A' },
        { playerId: id('Caro'), team: 'B' }, { playerId: id('Dani'), team: 'B' },
      ],
    };
    const m = await call(admin.token, 'POST', `/groups/${groupId}/matches`, body);
    expect(m.json().venue).toEqual({ id: venue.id, name: 'Parque' });
    expect((await call(admin.token, 'GET', `/groups/${groupId}/venues`)).json()[0].matchCount).toBe(1);

    expect((await call(admin.token, 'DELETE', `/groups/${groupId}/venues/${venue.id}`)).statusCode).toBe(204);
    const list = (await call(admin.token, 'GET', `/groups/${groupId}/matches`)).json();
    expect(list[0].venue).toBeNull();
  });

  it('una cancha de otro grupo no sirve', async () => {
    const { admin, groupId, id } = await setup();
    const other = (await call(admin.token, 'POST', '/groups', { name: 'Otro' })).json();
    const venue = (await call(admin.token, 'POST', `/groups/${other.id}/venues`, { name: 'Lejos' })).json();
    expect((await call(admin.token, 'PATCH', `/groups/${groupId}/venues/${venue.id}`, { name: 'X' })).statusCode).toBe(404);
    const m = await call(admin.token, 'POST', `/groups/${groupId}/matches`, {
      playedAt: '2026-11-20T23:00:00Z', format: 'ONE_SET', sets: [{ a: 6, b: 2 }], venueId: venue.id,
      participants: [
        { playerId: id('Ana'), team: 'A' }, { playerId: id('Beto'), team: 'A' },
        { playerId: id('Caro'), team: 'B' }, { playerId: id('Dani'), team: 'B' },
      ],
    });
    expect(m.statusCode).toBe(400);
  });
});
