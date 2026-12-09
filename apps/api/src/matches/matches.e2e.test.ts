import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import { seedDemo } from '../demo/seed-demo';
import type { PrismaService } from '../prisma/prisma.service';

let app: NestFastifyApplication;
let prisma: PrismaService;

beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => app?.close());

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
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

describe('grupos y jugadores', () => {
  it('quien crea el grupo queda ADMIN y con su jugador vinculado', async () => {
    const ana = await account('Ana');
    const res = await call(ana.token, 'POST', '/groups', { name: 'Jueves' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Jueves', role: 'ADMIN', memberCount: 1 });
    const players = (await call(ana.token, 'GET', `/groups/${res.json().id}/players`)).json();
    expect(players).toEqual([expect.objectContaining({ displayName: 'Ana', hasAccount: true })]);
    const g = await prisma.group.findUniqueOrThrow({ where: { id: res.json().id } });
    expect(g.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });

  it('rechaza una zona horaria inválida', async () => {
    const ana = await account('Ana');
    expect((await call(ana.token, 'POST', '/groups', { name: 'X', timezone: 'Marte/Olympus' })).statusCode).toBe(400);
  });

  it('rechaza un jugador con el mismo nombre que otro activo, sin importar mayúsculas', async () => {
    const { admin, groupId } = await setup();
    expect((await call(admin.token, 'POST', `/groups/${groupId}/players`, { displayName: 'beto' })).statusCode).toBe(409);
  });

  it('un PLAYER no puede crear jugadores', async () => {
    const { member, groupId } = await setup();
    expect((await call(member.token, 'POST', `/groups/${groupId}/players`, { displayName: 'Zoe' })).statusCode).toBe(403);
  });
});

describe('partidos', () => {
  it('cargar un partido recalcula el ELO al instante', async () => {
    const { admin, groupId, id } = await setup();
    const res = await call(admin.token, 'POST', `/groups/${groupId}/matches`, matchBody(id));
    expect(res.statusCode).toBe(201);
    const m = res.json();
    expect(m.winner).toBe('A');
    expect(m.teamA.map((p: { delta: number }) => p.delta)).toEqual([20, 20]); // calibración: ±20
    expect(m.teamB.map((p: { delta: number }) => p.delta)).toEqual([-20, -20]);
    const { rows } = (await call(admin.token, 'GET', `/groups/${groupId}/ranking`)).json();
    expect(rows.find((r: { displayName: string }) => r.displayName === 'Ana')).toMatchObject({ rating: 1020, gamesPlayed: 1, wins: 1 });
  });

  it('un COLLABORATOR puede cargar; un PLAYER no', async () => {
    const { collab, member, groupId, id } = await setup();
    expect((await call(collab.token, 'POST', `/groups/${groupId}/matches`, matchBody(id))).statusCode).toBe(201);
    expect((await call(member.token, 'POST', `/groups/${groupId}/matches`, matchBody(id))).statusCode).toBe(403);
  });

  it('valida resultado, fecha y que los jugadores sean del grupo', async () => {
    const { admin, groupId, id } = await setup();
    const url = `/groups/${groupId}/matches`;
    expect((await call(admin.token, 'POST', url, matchBody(id, [{ a: 6, b: 3 }]))).statusCode).toBe(400); // sin terminar
    expect((await call(admin.token, 'POST', url, matchBody(id, undefined, '2099-01-01T00:00:00Z'))).statusCode).toBe(400);

    const other = await account('Otro');
    const otherGroup = (await call(other.token, 'POST', '/groups', { name: 'Ajeno' })).json();
    const stranger = (await call(other.token, 'GET', `/groups/${otherGroup.id}/players`)).json()[0].id;
    const body = matchBody(id);
    body.participants[3].playerId = stranger;
    const res = await call(admin.token, 'POST', url, body);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('no existe en el grupo');
  });

  it('editar y borrar recalculan', async () => {
    const { admin, groupId, id } = await setup();
    const url = `/groups/${groupId}/matches`;
    const m = (await call(admin.token, 'POST', url, matchBody(id))).json();

    const fetched = await call(admin.token, 'GET', `${url}/${m.id}`);
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json()).toEqual(m);
    expect((await call(admin.token, 'GET', `${url}/no-existe`)).statusCode).toBe(404);

    // Invertir el resultado: ahora gana B.
    const edited = await call(admin.token, 'PUT', `${url}/${m.id}`, matchBody(id, [{ a: 3, b: 6 }, { a: 4, b: 6 }]));
    expect(edited.statusCode).toBe(200);
    expect(edited.json().winner).toBe('B');
    let rows = (await call(admin.token, 'GET', `/groups/${groupId}/ranking`)).json().rows;
    expect(rows.find((r: { displayName: string }) => r.displayName === 'Ana').rating).toBe(980);

    expect((await call(admin.token, 'DELETE', `${url}/${m.id}`)).statusCode).toBe(204);
    rows = (await call(admin.token, 'GET', `/groups/${groupId}/ranking`)).json().rows;
    expect(rows).toHaveLength(0);
    expect((await call(admin.token, 'GET', url)).json()).toHaveLength(0);
  });

  it('lista del más reciente al más viejo y pagina con before', async () => {
    const { admin, groupId, id } = await setup();
    const url = `/groups/${groupId}/matches`;
    for (const day of ['2026-11-01', '2026-11-08', '2026-11-15']) {
      await call(admin.token, 'POST', url, matchBody(id, undefined, `${day}T23:00:00Z`));
    }
    const all = (await call(admin.token, 'GET', url)).json();
    expect(all.map((m: { playedAt: string }) => m.playedAt.slice(0, 10))).toEqual(['2026-11-15', '2026-11-08', '2026-11-01']);
    const page = (await call(admin.token, 'GET', `${url}?limit=1&before=${encodeURIComponent(all[0].playedAt)}`)).json();
    expect(page.map((m: { playedAt: string }) => m.playedAt.slice(0, 10))).toEqual(['2026-11-08']);
  });

  it('pagina sin saltear partidos jugados a la misma hora', async () => {
    const { admin, groupId, id } = await setup();
    const url = `/groups/${groupId}/matches`;
    for (let i = 0; i < 5; i++) await call(admin.token, 'POST', url, matchBody(id, undefined, '2026-11-20T23:00:00Z'));
    const seen: string[] = [];
    let page: { id: string; playedAt: string }[] = (await call(admin.token, 'GET', `${url}?limit=2`)).json();
    while (page.length) {
      seen.push(...page.map((m) => m.id));
      const last = page.at(-1)!;
      page = (await call(admin.token, 'GET', `${url}?limit=2&before=${encodeURIComponent(last.playedAt)}&beforeId=${last.id}`)).json();
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('el demo es de solo lectura y sus partidos de torneo no se editan por /matches', async () => {
    await seedDemo(prisma);
    const demo = (await app.inject({ method: 'POST', url: '/auth/demo' })).json();
    const group = await prisma.group.findFirstOrThrow({ where: { isDemo: true } });
    const list = await call(demo.accessToken, 'GET', `/groups/${group.id}/matches?limit=5`);
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(5);

    // Aun siendo ADMIN del demo, escribir está prohibido.
    await prisma.groupMember.updateMany({ where: { groupId: group.id, userId: demo.user.id }, data: { role: 'ADMIN' } });
    const tm = await prisma.match.findFirstOrThrow({ where: { groupId: group.id, tournamentId: { not: null } } });
    expect((await call(demo.accessToken, 'DELETE', `/groups/${group.id}/matches/${tm.id}`)).statusCode).toBe(403);

    // Fuera del demo, un partido de torneo responde 409.
    await prisma.group.update({ where: { id: group.id }, data: { isDemo: false } });
    expect((await call(demo.accessToken, 'DELETE', `/groups/${group.id}/matches/${tm.id}`)).statusCode).toBe(409);
  }, 120_000);
});
