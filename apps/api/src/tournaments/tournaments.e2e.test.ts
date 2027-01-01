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

beforeEach(async () => resetDb(prisma));

/** Ana (dueña), Ceci (colaboradora), Pepe (PLAYER) y jugadores sin cuenta hasta completar `n`. */
async function setup(n = 8) {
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
  const names = ['Beto', 'Caro', 'Dani', 'Eli', 'Fede', 'Gabi', 'Hugo', 'Ines', 'Juan'];
  for (const name of names) await call(admin.token, 'POST', `/groups/${group.id}/players`, { displayName: name });
  const players = (await call(admin.token, 'GET', `/groups/${group.id}/players`)).json() as { id: string; displayName: string }[];
  const id = (x: string) => players.find((p) => p.displayName === x)!.id;
  const entrants = ['Ana', ...names].slice(0, n).map(id);
  const url = `/groups/${group.id}/tournaments`;
  return { admin, collab, member, groupId: group.id as string, id, entrants, url };
}

const W = { sets: [{ a: 6, b: 3 }] }; // gana la pareja A
const L = { sets: [{ a: 2, b: 6 }] }; // gana la pareja B

type Detail = {
  id: string; status: string; rounds: number; champions: string[] | null;
  pairs: { id: string; seed: number; wildcard: boolean; players: { playerId: string }[] }[];
  slots: { id: string; round: number; position: number; pairAId: string; pairBId: string | null; winnerPairId: string | null; editable: boolean }[];
};
const slot = (t: Detail, round: number, position: number) => t.slots.find((s) => s.round === round && s.position === position)!;

describe('torneo relámpago', () => {
  it('borrador → sorteo → semis → final: campeones con bonus', async () => {
    const { admin, collab, member, groupId, entrants, url } = await setup(8);
    const body = { name: 'Relámpago', playerIds: entrants };
    expect((await call(member.token, 'POST', url, body)).statusCode).toBe(403);
    const created = await call(collab.token, 'POST', url, body);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ status: 'DRAFT', entrantCount: 8, bonusChampion: 15, bonusRunnerUp: 8, pairs: [], slots: [] });
    const tUrl = `${url}/${created.json().id}`;

    let t: Detail = (await call(collab.token, 'POST', `${tUrl}/draw`, { pairingMode: 'BALANCED' })).json();
    expect(t.status).toBe('IN_PROGRESS');
    expect(t.rounds).toBe(2);
    expect(t.pairs.map((p) => p.seed)).toEqual([1, 2, 3, 4]);
    expect(t.slots).toHaveLength(2);
    // 1 vs 4 y 2 vs 3.
    expect(slot(t, 1, 0)).toMatchObject({ pairAId: t.pairs[0].id, pairBId: t.pairs[3].id });
    expect((await call(collab.token, 'POST', `${tUrl}/draw`, { pairingMode: 'BALANCED' })).statusCode).toBe(409);
    expect((await call(collab.token, 'PUT', `${tUrl}/slots/${slot(t, 1, 0).id}/result`, { sets: [{ a: 6, b: 3 }, { a: 6, b: 3 }] })).statusCode).toBe(400);

    await call(collab.token, 'PUT', `${tUrl}/slots/${slot(t, 1, 0).id}/result`, W);
    t = (await call(collab.token, 'PUT', `${tUrl}/slots/${slot(t, 1, 1).id}/result`, L)).json();
    const final = slot(t, 2, 0);
    expect(final).toMatchObject({ pairAId: t.pairs[0].id, pairBId: t.pairs[2].id, winnerPairId: null });

    t = (await call(collab.token, 'PUT', `${tUrl}/slots/${final.id}/result`, W)).json();
    expect(t.status).toBe('FINISHED');
    expect(t.champions).toHaveLength(2);
    const bonus = await prisma.ratingChange.findMany({ where: { kind: 'TOURNAMENT_BONUS', seasonId: null } });
    expect(bonus.map((b) => b.delta).sort()).toEqual([15, 15, 8, 8].sort());
    expect(await prisma.match.count({ where: { tournamentId: t.id } })).toBe(3);

    const list = (await call(member.token, 'GET', url)).json();
    expect(list).toMatchObject([{ status: 'FINISHED', champions: t.champions }]);
    // Los partidos del torneo no se editan por /matches.
    const m = await prisma.match.findFirst({ where: { tournamentId: t.id } });
    expect((await call(admin.token, 'DELETE', `/groups/${groupId}/matches/${m!.id}`)).statusCode).toBe(409);
  });

  it('impares: hace falta un comodín, y la mejor pareja pasa directo', async () => {
    const { admin, entrants, id, url } = await setup(5);
    const tUrl = `${url}/${(await call(admin.token, 'POST', url, { name: 'X', playerIds: entrants })).json().id}`;
    expect((await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'RANDOM' })).statusCode).toBe(400);
    expect((await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'RANDOM', wildcardPlayerId: entrants[0] })).statusCode).toBe(400);
    const t: Detail = (await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'BALANCED', wildcardPlayerId: id('Fede') })).json();
    expect(t.pairs).toHaveLength(3);
    expect(t.pairs.filter((p) => p.wildcard)).toHaveLength(1);
    expect(t.rounds).toBe(2);
    expect(slot(t, 1, 0)).toMatchObject({ pairBId: null, winnerPairId: t.pairs[0].id, editable: false });
    const after: Detail = (await call(admin.token, 'PUT', `${tUrl}/slots/${slot(t, 1, 1).id}/result`, W)).json();
    expect(slot(after, 2, 0)).toMatchObject({ pairAId: t.pairs[0].id, pairBId: slot(t, 1, 1).pairAId });
  });

  it('corregir un resultado mueve el cuadro; si ya se jugó la ronda siguiente, no', async () => {
    const { admin, entrants, url } = await setup(8);
    const tUrl = `${url}/${(await call(admin.token, 'POST', url, { name: 'X', playerIds: entrants })).json().id}`;
    let t: Detail = (await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'RANDOM' })).json();
    const [s0, s1] = [slot(t, 1, 0), slot(t, 1, 1)];
    await call(admin.token, 'PUT', `${tUrl}/slots/${s0.id}/result`, W);
    t = (await call(admin.token, 'PUT', `${tUrl}/slots/${s1.id}/result`, W)).json();
    expect(slot(t, 2, 0).pairAId).toBe(s0.pairAId);
    t = (await call(admin.token, 'PUT', `${tUrl}/slots/${s0.id}/result`, L)).json();
    expect(slot(t, 2, 0).pairAId).toBe(s0.pairBId);
    expect(await prisma.match.count()).toBe(2);
    await call(admin.token, 'PUT', `${tUrl}/slots/${slot(t, 2, 0).id}/result`, W);
    expect((await call(admin.token, 'PUT', `${tUrl}/slots/${s0.id}/result`, W)).statusCode).toBe(409);
  });

  it('parejas a mano, edición y borrado en borrador, y cancelar', async () => {
    const { admin, member, entrants: [a, b, c, d], url } = await setup(4);
    const created = (await call(admin.token, 'POST', url, { name: 'X', playerIds: [a, b, c] })).statusCode;
    expect(created).toBe(400);
    const t = (await call(admin.token, 'POST', url, { name: 'X', playerIds: [a, b, c, d] })).json();
    const tUrl = `${url}/${t.id}`;
    expect((await call(admin.token, 'PATCH', tUrl, { name: 'Y', playerIds: [a, b, c, d], bonusChampion: 20 })).json()).toMatchObject({ name: 'Y', bonusChampion: 20 });
    expect((await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'MANUAL', pairs: [[a, b], [c, a]] })).statusCode).toBe(400);
    const drawn: Detail = (await call(admin.token, 'POST', `${tUrl}/draw`, { pairingMode: 'MANUAL', pairs: [[a, c], [b, d]] })).json();
    expect(drawn.rounds).toBe(1);
    expect(drawn.pairs.map((p) => p.players.map((x) => x.playerId).sort())).toEqual(expect.arrayContaining([[a, c].sort(), [b, d].sort()]));
    expect((await call(admin.token, 'PATCH', tUrl, { name: 'Z', playerIds: [a, b, c, d] })).statusCode).toBe(409);
    expect((await call(admin.token, 'DELETE', tUrl)).statusCode).toBe(409);
    expect((await call(member.token, 'POST', `${tUrl}/cancel`)).statusCode).toBe(403);
    expect((await call(admin.token, 'POST', `${tUrl}/cancel`)).json().status).toBe('CANCELLED');

    const other = (await call(admin.token, 'POST', url, { name: 'Borrar', playerIds: [a, b, c, d] })).json();
    expect((await call(admin.token, 'DELETE', `${url}/${other.id}`)).statusCode).toBe(204);
    expect((await call(admin.token, 'GET', url)).json()).toHaveLength(1);
  });
});
