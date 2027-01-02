import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import type { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { PushSender, type PushMessage, type PushResult } from './push.sender';

let app: NestFastifyApplication;
let prisma: PrismaService;
let notifications: NotificationsService;
let sent: PushMessage[];
let reply: (m: PushMessage) => PushResult;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
  notifications = app.get(NotificationsService);
  vi.spyOn(app.get(PushSender), 'send').mockImplementation(async (msgs) => {
    sent.push(...msgs);
    return msgs.map(reply);
  });
});
afterAll(async () => app?.close());
beforeEach(async () => {
  await resetDb(prisma);
  sent = [];
  reply = () => 'ok';
});

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (token: string, method: Method, url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

async function account(name: string) {
  const res = await app.inject({
    method: 'POST', url: '/auth/register',
    payload: { email: `${name.toLowerCase()}@test.com`, password: 'secreta123', name },
  });
  return { token: res.json().accessToken as string, userId: res.json().user.id as string };
}
const tokenOf = (name: string) => `ExponentPushToken[${name}]`;

/** Ana (dueña) y Beto (PLAYER, vinculado a su jugador), cada uno con su teléfono; Caro y Dani sin cuenta. */
async function setup() {
  const ana = await account('Ana');
  const beto = await account('Beto');
  const group = (await call(ana.token, 'POST', '/groups', { name: 'Martes' })).json();
  await prisma.groupMember.create({ data: { groupId: group.id, userId: beto.userId, role: 'PLAYER' } });
  for (const n of ['Beto', 'Caro', 'Dani']) await call(ana.token, 'POST', `/groups/${group.id}/players`, { displayName: n });
  const players = (await call(ana.token, 'GET', `/groups/${group.id}/players`)).json() as { id: string; displayName: string }[];
  const id = (n: string) => players.find((p) => p.displayName === n)!.id;
  await prisma.player.update({ where: { id: id('Beto') }, data: { userId: beto.userId } });
  for (const [u, n] of [[ana, 'ana'], [beto, 'beto']] as const) {
    expect((await call(u.token, 'PUT', '/me/push-token', { token: tokenOf(n) })).statusCode).toBe(204);
  }
  return { ana, beto, groupId: group.id as string, id };
}

describe('notificaciones', () => {
  it('partido nuevo: le llega a los jugadores con cuenta, no a quien lo cargó', async () => {
    const { ana, groupId, id } = await setup();
    await call(ana.token, 'POST', `/groups/${groupId}/matches`, {
      playedAt: '2026-11-20T23:00:00Z', format: 'BEST_OF_3', sets: [{ a: 3, b: 6 }, { a: 4, b: 6 }],
      participants: [
        { playerId: id('Ana'), team: 'A' }, { playerId: id('Caro'), team: 'A' },
        { playerId: id('Beto'), team: 'B' }, { playerId: id('Dani'), team: 'B' },
      ],
    });
    await notifications.flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: tokenOf('beto'),
      title: 'Martes',
      body: 'Ganaste 6-3 6-4 con Dani contra Ana y Caro · +20',
      data: { kind: 'match', groupId },
    });
  });

  it('pedido "Soy yo" a los admins y su respuesta a quien lo pidió', async () => {
    const { ana, groupId } = await setup();
    const pepe = await account('Pepe');
    await call(pepe.token, 'PUT', '/me/push-token', { token: tokenOf('pepe') });
    await prisma.groupMember.create({ data: { groupId, userId: pepe.userId, role: 'PLAYER' } });
    const caro = (await call(ana.token, 'GET', `/groups/${groupId}/players`)).json().find((p: { displayName: string }) => p.displayName === 'Caro');
    const claim = (await call(pepe.token, 'POST', `/groups/${groupId}/claims`, { playerId: caro.id })).json();
    await notifications.flush();
    expect(sent.map((m) => [m.to, m.body])).toEqual([[tokenOf('ana'), 'Pepe dice ser Caro. Aprobalo o rechazalo.']]);

    sent = [];
    await call(ana.token, 'POST', `/groups/${groupId}/claims/${claim.id}/approve`);
    await notifications.flush();
    expect(sent.map((m) => [m.to, m.body])).toEqual([[tokenOf('pepe'), 'Ya sos Caro: su ELO y su historial son tuyos.']]);
  });

  it('un token que Expo da por muerto se borra; cerrar sesión lo quita', async () => {
    const { ana, beto, groupId, id } = await setup();
    reply = () => 'invalid';
    await call(ana.token, 'POST', `/groups/${groupId}/matches`, {
      playedAt: '2026-11-20T23:00:00Z', format: 'ONE_SET', sets: [{ a: 6, b: 1 }],
      participants: [
        { playerId: id('Ana'), team: 'A' }, { playerId: id('Beto'), team: 'A' },
        { playerId: id('Caro'), team: 'B' }, { playerId: id('Dani'), team: 'B' },
      ],
    });
    await notifications.flush();
    expect(await prisma.pushToken.count({ where: { userId: beto.userId } })).toBe(0);

    await call(ana.token, 'DELETE', '/me/push-token', { token: tokenOf('ana') });
    expect(await prisma.pushToken.count()).toBe(0);
    expect((await call(ana.token, 'PUT', '/me/push-token', { token: 'cualquiera' })).statusCode).toBe(400);
  });

  it('el mismo teléfono con otra cuenta: el token pasa a la nueva', async () => {
    const { ana, beto } = await setup();
    await call(beto.token, 'PUT', '/me/push-token', { token: tokenOf('ana') });
    const t = await prisma.pushToken.findUniqueOrThrow({ where: { token: tokenOf('ana') } });
    expect(t.userId).toBe(beto.userId);
    expect(ana.userId).not.toBe(beto.userId);
  });
});
