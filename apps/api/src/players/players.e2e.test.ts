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

describe('jugadores', () => {
  it('la ficha trae histórico, temporadas e historial visto desde el jugador', async () => {
    const { admin, member, groupId, id } = await setup();
    await call(admin.token, 'POST', `/groups/${groupId}/seasons`, { name: 'Nov', startDay: '2026-11-01', endDay: '2026-11-30', eloConfig: DEFAULT_ELO_CONFIG });
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id));
    const p = (await call(member.token, 'GET', `/groups/${groupId}/players/${id('Caro')}/profile`)).json();
    expect(p.player).toMatchObject({ displayName: 'Caro', active: true });
    expect(p.standings.map((s: { name: string }) => s.name)).toEqual(['Histórico', 'Nov']);
    expect(p.standings[0]).toMatchObject({ rating: 980, position: 3, gamesPlayed: 1, wins: 0 });
    expect(p.history).toEqual([
      expect.objectContaining({ kind: 'MATCH', delta: -20, rating: 980, won: false, partner: 'Dani', rivals: ['Ana', 'Beto'], mySide: 'B' }),
    ]);
  });

  it('renombrar y dar de baja: solo ADMIN o COLLABORATOR; la baja lo saca del ranking', async () => {
    const { admin, collab, member, groupId, id } = await setup();
    await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id));
    const url = `/groups/${groupId}/players/${id('Dani')}`;
    expect((await call(member.token, 'PATCH', url, { displayName: 'X' })).statusCode).toBe(403);
    expect((await call(collab.token, 'PATCH', url, { displayName: 'beto' })).statusCode).toBe(409);
    expect((await call(collab.token, 'PATCH', url, { displayName: 'Daniel' })).json()).toMatchObject({ displayName: 'Daniel' });
    expect((await call(collab.token, 'PATCH', url, { active: false })).json().active).toBe(false);
    const rows = (await call(member.token, 'GET', `/groups/${groupId}/ranking`)).json().rows as { displayName: string }[];
    expect(rows.map((r) => r.displayName)).not.toContain('Daniel');
    expect((await call(collab.token, 'GET', `/groups/${groupId}/inactive-players`)).json()).toMatchObject([{ displayName: 'Daniel' }]);
    expect((await call(member.token, 'GET', `${url}/profile`)).json().standings[0].position).toBeNull();
    await call(collab.token, 'PATCH', url, { active: true });
    expect((await call(member.token, 'GET', `/groups/${groupId}/ranking`)).json().rows).toHaveLength(4);
  });
});
