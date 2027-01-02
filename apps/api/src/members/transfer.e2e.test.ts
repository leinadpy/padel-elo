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

describe('transferir el grupo', () => {
  it('el dueño lo pasa a un PLAYER, que queda dueño y ADMIN; el anterior sigue admin y ya se puede ir', async () => {
    const ana = await account('Ana');
    const pepe = await account('Pepe');
    const group = (await call(ana.token, 'POST', '/groups', { name: 'Martes' })).json();
    await prisma.groupMember.create({ data: { groupId: group.id, userId: pepe.userId, role: 'PLAYER' } });

    expect((await call(pepe.token, 'POST', `/groups/${group.id}/transfer`, { userId: pepe.userId })).statusCode).toBe(403);
    expect((await call(ana.token, 'POST', `/groups/${group.id}/transfer`, { userId: ana.userId })).statusCode).toBe(409);
    expect((await call(ana.token, 'POST', `/groups/${group.id}/transfer`, { userId: 'nadie' })).statusCode).toBe(404);

    expect((await call(ana.token, 'POST', `/groups/${group.id}/transfer`, { userId: pepe.userId })).statusCode).toBe(204);
    const members = (await call(ana.token, 'GET', `/groups/${group.id}/members`)).json() as { name: string; role: string; isOwner: boolean }[];
    expect(members.map((m) => [m.name, m.role, m.isOwner])).toEqual([
      ['Ana', 'ADMIN', false],
      ['Pepe', 'ADMIN', true],
    ]);
    const mine = (await call(pepe.token, 'GET', '/groups')).json();
    expect(mine[0].isOwner).toBe(true);
    expect((await call(ana.token, 'DELETE', `/groups/${group.id}`)).statusCode).toBe(403);
    expect((await call(ana.token, 'POST', `/groups/${group.id}/leave`)).statusCode).toBe(204);
  });
});
