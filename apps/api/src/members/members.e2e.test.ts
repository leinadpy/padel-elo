import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import { seedDemo } from '../demo/seed-demo';
import type { PrismaService } from '../prisma/prisma.service';

let app: NestFastifyApplication;
let prisma: PrismaService;

beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => app?.close());
beforeEach(async () => resetDb(prisma));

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

/** Ana crea el grupo y carga a "Beto" y "Caro" sin cuenta. */
async function setup() {
  const ana = await account('Ana');
  const group = (await call(ana.token, 'POST', '/groups', { name: 'Martes' })).json();
  const url = `/groups/${group.id}`;
  for (const n of ['Beto', 'Caro']) await call(ana.token, 'POST', `${url}/players`, { displayName: n });
  const players = (await call(ana.token, 'GET', `${url}/players`)).json() as { id: string; displayName: string }[];
  const id = (n: string) => players.find((p) => p.displayName === n)!.id;
  return { ana, groupId: group.id as string, code: group.inviteCode as string, url, id };
}

const myGroup = async (token: string, groupId: string) =>
  ((await call(token, 'GET', '/groups')).json() as { id: string }[]).find((g) => g.id === groupId);

describe('unirse con el código', () => {
  it('el ADMIN ve el código; quien lo usa entra como PLAYER, sin duplicarse', async () => {
    const { ana, groupId, code } = await setup();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    const beto = await account('Beto');
    const res = await call(beto.token, 'POST', '/groups/join', { code: code.toLowerCase() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: groupId, role: 'PLAYER', inviteCode: null, myPlayerId: null, memberCount: 2 });
    expect((await call(beto.token, 'POST', '/groups/join', { code })).json().memberCount).toBe(2);
    expect(await myGroup(ana.token, groupId)).toMatchObject({ role: 'ADMIN', memberCount: 2 });
  });

  it('un código inválido o el del demo responden 404', async () => {
    await seedDemo(prisma);
    const beto = await account('Beto');
    expect((await call(beto.token, 'POST', '/groups/join', { code: 'ZZZZZZZZ' })).statusCode).toBe(404);
    expect((await call(beto.token, 'POST', '/groups/join', { code: 'DEMO2026' })).statusCode).toBe(404);
  }, 120_000);

  it('el ADMIN puede regenerar el código y el viejo deja de servir', async () => {
    const { ana, url, code } = await setup();
    const res = await call(ana.token, 'POST', `${url}/invite-code`);
    expect(res.statusCode).toBe(200);
    expect(res.json().inviteCode).not.toBe(code);
    const beto = await account('Beto');
    expect((await call(beto.token, 'POST', '/groups/join', { code })).statusCode).toBe(404);
    await call(beto.token, 'POST', '/groups/join', { code: res.json().inviteCode });
    expect((await call(beto.token, 'POST', `${url}/invite-code`)).statusCode).toBe(403);
  });
});

describe('reclamo "Soy yo"', () => {
  it('el ADMIN aprueba: el usuario hereda el jugador y su historial', async () => {
    const { ana, groupId, code, url, id } = await setup();
    const beto = await account('Beto');
    await call(beto.token, 'POST', '/groups/join', { code });

    const claim = await call(beto.token, 'POST', `${url}/claims`, { playerId: id('Beto') });
    expect(claim.statusCode).toBe(201);
    expect(claim.json()).toMatchObject({ playerName: 'Beto', userName: 'Beto', mine: true });
    expect((await myGroup(ana.token, groupId))).toMatchObject({ pendingClaims: 1 });

    // El ADMIN ve todos; Beto solo el suyo; un PLAYER no decide.
    expect((await call(ana.token, 'GET', `${url}/claims`)).json()).toHaveLength(1);
    expect((await call(beto.token, 'GET', `${url}/claims`)).json()).toHaveLength(1);
    expect((await call(beto.token, 'POST', `${url}/claims/${claim.json().id}/approve`)).statusCode).toBe(403);

    expect((await call(ana.token, 'POST', `${url}/claims/${claim.json().id}/approve`)).statusCode).toBe(204);
    expect(await myGroup(beto.token, groupId)).toMatchObject({ myPlayerId: id('Beto') });
    expect(await myGroup(ana.token, groupId)).toMatchObject({ pendingClaims: 0 });
    const c = await prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.json().id } });
    expect(c).toMatchObject({ status: 'APPROVED', decidedById: ana.userId });

    // Ya vinculado: no puede pedir otro.
    expect((await call(beto.token, 'POST', `${url}/claims`, { playerId: id('Caro') })).statusCode).toBe(409);
  });

  it('un pedido pendiente por usuario y por jugador; se puede cancelar o rechazar', async () => {
    const { ana, code, url, id } = await setup();
    const beto = await account('Beto');
    const caro = await account('Caro');
    for (const u of [beto, caro]) await call(u.token, 'POST', '/groups/join', { code });

    const first = (await call(beto.token, 'POST', `${url}/claims`, { playerId: id('Beto') })).json();
    expect((await call(beto.token, 'POST', `${url}/claims`, { playerId: id('Caro') })).statusCode).toBe(409);
    expect((await call(caro.token, 'POST', `${url}/claims`, { playerId: id('Beto') })).statusCode).toBe(409);
    expect((await call(caro.token, 'POST', `${url}/claims`, { playerId: id('Ana') })).statusCode).toBe(409); // ya tiene cuenta

    // Caro no puede cancelar el de Beto; Beto sí.
    expect((await call(caro.token, 'DELETE', `${url}/claims/${first.id}`)).statusCode).toBe(404);
    expect((await call(beto.token, 'DELETE', `${url}/claims/${first.id}`)).statusCode).toBe(204);

    const second = (await call(caro.token, 'POST', `${url}/claims`, { playerId: id('Beto') })).json();
    expect((await call(ana.token, 'POST', `${url}/claims/${second.id}/reject`)).statusCode).toBe(204);
    expect((await call(ana.token, 'POST', `${url}/claims/${second.id}/approve`)).statusCode).toBe(404);
    expect((await prisma.player.findUniqueOrThrow({ where: { id: id('Beto') } })).userId).toBeNull();
  });
});

describe('invitación a un jugador', () => {
  it('se acepta sin aprobación: entra al grupo y queda vinculado', async () => {
    const { ana, groupId, url, id } = await setup();
    const inv = await call(ana.token, 'POST', `${url}/players/${id('Beto')}/invites`, {});
    expect(inv.statusCode).toBe(201);
    const { token, link } = inv.json();
    expect(link).toBe(`padelelo://invite/${token}`);
    expect((await call(ana.token, 'GET', `${url}/players`)).json().find((p: { id: string }) => p.id === id('Beto')).invitePending).toBe(true);

    const beto = await account('Beto');
    const preview = await call(beto.token, 'GET', `/invites/${token}`);
    expect(preview.json()).toMatchObject({ groupId, groupName: 'Martes', playerName: 'Beto', alreadyMember: false });

    const res = await call(beto.token, 'POST', `/invites/${token}/accept`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: groupId, role: 'PLAYER', myPlayerId: id('Beto') });

    // Ya usada.
    const caro = await account('Caro');
    expect((await call(caro.token, 'POST', `/invites/${token}/accept`)).statusCode).toBe(410);
  });

  it('una invitación nueva revoca la anterior, y vence', async () => {
    const { ana, url, id } = await setup();
    const old = (await call(ana.token, 'POST', `${url}/players/${id('Beto')}/invites`, {})).json().token;
    const fresh = (await call(ana.token, 'POST', `${url}/players/${id('Beto')}/invites`, {})).json().token;
    const beto = await account('Beto');
    expect((await call(beto.token, 'GET', `/invites/${old}`)).statusCode).toBe(410);

    await prisma.playerInvite.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await call(beto.token, 'POST', `/invites/${fresh}/accept`);
    expect(expired.statusCode).toBe(410);
    expect(expired.json().message).toContain('venció');
    expect((await call(beto.token, 'GET', '/invites/no-existe-este-token')).statusCode).toBe(404);
  });

  it('atada a un email, solo esa cuenta la acepta', async () => {
    const { ana, url, id } = await setup();
    const { token } = (await call(ana.token, 'POST', `${url}/players/${id('Beto')}/invites`, { email: 'BETO@test.com' })).json();
    const caro = await account('Caro');
    expect((await call(caro.token, 'POST', `/invites/${token}/accept`)).statusCode).toBe(403);
    const beto = await account('Beto');
    expect((await call(beto.token, 'POST', `/invites/${token}/accept`)).statusCode).toBe(200);
  });

  it('solo un ADMIN invita, y no a un jugador que ya tiene cuenta', async () => {
    const { ana, code, url, id } = await setup();
    const beto = await account('Beto');
    await call(beto.token, 'POST', '/groups/join', { code });
    expect((await call(beto.token, 'POST', `${url}/players/${id('Caro')}/invites`, {})).statusCode).toBe(403);
    expect((await call(ana.token, 'POST', `${url}/players/${id('Ana')}/invites`, {})).statusCode).toBe(409);
  });

  it('aceptarla cierra los pedidos colgados y quien ya tiene jugador no puede usarla', async () => {
    const { ana, code, url, id } = await setup();
    const beto = await account('Beto');
    const caro = await account('Caro');
    for (const u of [beto, caro]) await call(u.token, 'POST', '/groups/join', { code });
    const betoClaim = (await call(beto.token, 'POST', `${url}/claims`, { playerId: id('Caro') })).json(); // se equivocó

    const { token } = (await call(ana.token, 'POST', `${url}/players/${id('Beto')}/invites`, {})).json();
    expect((await call(ana.token, 'POST', `/invites/${token}/accept`)).statusCode).toBe(409); // Ana ya es Ana
    expect((await call(beto.token, 'POST', `/invites/${token}/accept`)).statusCode).toBe(200);
    expect((await prisma.playerClaim.findUniqueOrThrow({ where: { id: betoClaim.id } })).status).toBe('CANCELLED');

    // Revocar deja sin efecto la invitación de Caro.
    const caroInv = (await call(ana.token, 'POST', `${url}/players/${id('Caro')}/invites`, {})).json().token;
    expect((await call(ana.token, 'DELETE', `${url}/players/${id('Caro')}/invites`)).statusCode).toBe(204);
    expect((await call(caro.token, 'POST', `/invites/${caroInv}/accept`)).statusCode).toBe(410);
  });
});

describe('miembros', () => {
  /** Ana (dueña), Beto vinculado a su jugador, Caro sin jugador. */
  async function withMembers() {
    const s = await setup();
    const beto = await account('Beto');
    const caro = await account('Caro');
    for (const u of [beto, caro]) await call(u.token, 'POST', '/groups/join', { code: s.code });
    const { token } = (await call(s.ana.token, 'POST', `${s.url}/players/${s.id('Beto')}/invites`, {})).json();
    await call(beto.token, 'POST', `/invites/${token}/accept`);
    return { ...s, beto, caro };
  }

  it('lista admins primero, con su jugador y quién es el dueño', async () => {
    const { ana, beto, url, id } = await withMembers();
    const list = (await call(beto.token, 'GET', `${url}/members`)).json();
    expect(list.map((m: { name: string; role: string }) => `${m.name}:${m.role}`)).toEqual(['Ana:ADMIN', 'Beto:PLAYER', 'Caro:PLAYER']);
    expect(list[0]).toMatchObject({ userId: ana.userId, isOwner: true, isMe: false, playerName: 'Ana' });
    expect(list[1]).toMatchObject({ playerId: id('Beto'), isMe: true });
    expect(list[2]).toMatchObject({ playerId: null, playerName: null });
  });

  it('un ADMIN cambia roles; un PLAYER no; el dueño no se degrada', async () => {
    const { ana, beto, caro, url } = await withMembers();
    expect((await call(beto.token, 'PATCH', `${url}/members/${caro.userId}`, { role: 'ADMIN' })).statusCode).toBe(403);
    expect((await call(ana.token, 'PATCH', `${url}/members/${beto.userId}`, { role: 'COLLABORATOR' })).statusCode).toBe(204);
    expect((await call(ana.token, 'PATCH', `${url}/members/${beto.userId}`, { role: 'JEFE' })).statusCode).toBe(400);
    // Beto ya es colaborador: carga jugadores pero no maneja miembros.
    expect((await call(beto.token, 'POST', `${url}/players`, { displayName: 'Zoe' })).statusCode).toBe(201);
    expect((await call(beto.token, 'PATCH', `${url}/members/${caro.userId}`, { role: 'ADMIN' })).statusCode).toBe(403);

    expect((await call(ana.token, 'PATCH', `${url}/members/${ana.userId}`, { role: 'PLAYER' })).statusCode).toBe(409);
    expect((await call(ana.token, 'PATCH', `${url}/members/no-existe`, { role: 'PLAYER' })).statusCode).toBe(404);
  });

  it('un admin que no es dueño puede degradarse si queda otro admin', async () => {
    const { ana, caro, url } = await withMembers();
    await call(ana.token, 'PATCH', `${url}/members/${caro.userId}`, { role: 'ADMIN' });
    expect((await call(caro.token, 'PATCH', `${url}/members/${caro.userId}`, { role: 'PLAYER' })).statusCode).toBe(204);
  });

  it('expulsar desvincula su jugador sin borrar el historial', async () => {
    const { ana, beto, groupId, url, id } = await withMembers();
    expect((await call(ana.token, 'DELETE', `${url}/members/${beto.userId}`)).statusCode).toBe(204);
    expect(await myGroup(beto.token, groupId)).toBeUndefined();
    expect((await call(beto.token, 'GET', `${url}/players`)).statusCode).toBe(404);
    const p = await prisma.player.findUniqueOrThrow({ where: { id: id('Beto') } });
    expect(p).toMatchObject({ userId: null, active: true });
    expect((await call(ana.token, 'DELETE', `${url}/members/${ana.userId}`)).statusCode).toBe(409); // la dueña
  });

  it('cualquiera puede salir, y se cancelan sus pedidos; la dueña no', async () => {
    const { ana, caro, url, id } = await withMembers();
    const claim = (await call(caro.token, 'POST', `${url}/claims`, { playerId: id('Caro') })).json();
    expect((await call(caro.token, 'POST', `${url}/leave`)).statusCode).toBe(204);
    expect((await prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).status).toBe('CANCELLED');
    expect((await call(ana.token, 'POST', `${url}/leave`)).statusCode).toBe(409);
  });

  it('del demo no se sale ni se tocan roles', async () => {
    await seedDemo(prisma);
    const demo = (await app.inject({ method: 'POST', url: '/auth/demo' })).json();
    const group = await prisma.group.findFirstOrThrow({ where: { isDemo: true } });
    expect((await call(demo.accessToken, 'POST', `/groups/${group.id}/leave`)).statusCode).toBe(403);
    expect((await call(demo.accessToken, 'GET', `/groups/${group.id}/members`)).statusCode).toBe(200);
  }, 120_000);
});
