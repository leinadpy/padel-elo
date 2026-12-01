import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, resetDb } from '../../test/app';
import type { PrismaService } from '../prisma/prisma.service';
import { seedDemo } from './seed-demo';

let app: NestFastifyApplication;
let prisma: PrismaService;
let token: string;
let groupId: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
  await resetDb(prisma);
  await seedDemo(prisma);
  token = (await app.inject({ method: 'POST', url: '/auth/demo' })).json().accessToken;
}, 120_000);
afterAll(async () => app?.close());

const get = (url: string) => app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });

describe('grupo demo', () => {
  it('es reproducible: dos cargas dan el mismo ranking histórico', async () => {
    const snapshot = async () =>
      (await prisma.playerRating.findMany({ where: { seasonId: null }, include: { player: true } }))
        .map((r) => `${r.player.displayName}:${r.rating}:${r.gamesPlayed}`).sort();
    const first = await snapshot();
    await seedDemo(prisma);
    token = (await app.inject({ method: 'POST', url: '/auth/demo' })).json().accessToken;
    expect(await snapshot()).toEqual(first);
  }, 120_000);

  it('el usuario demo ve su grupo como PLAYER', async () => {
    const groups = (await get('/groups')).json();
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ name: 'Pádel de los martes (demo)', isDemo: true, role: 'PLAYER', memberCount: 2 });
    groupId = groups[0].id;
  });

  it('ranking histórico: 12 jugadores ordenados, con Alex marcado', async () => {
    const { rows } = (await get(`/groups/${groupId}/ranking`)).json();
    expect(rows).toHaveLength(12);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].rating).toBeGreaterThanOrEqual(rows[i].rating);
    expect(rows.filter((r: { mine: boolean }) => r.mine).map((r: { displayName: string }) => r.displayName)).toEqual(['Alex']);
  });

  it('cada partido impacta en el histórico y en su temporada', async () => {
    const seasons = (await get(`/groups/${groupId}/seasons`)).json();
    expect(seasons.map((s: { name: string }) => s.name)).toEqual(['Octubre – Noviembre', 'Agosto – Septiembre', 'Junio – Julio']);
    const hist = (await get(`/groups/${groupId}/ranking`)).json().rows;
    const histGames = hist.reduce((s: number, r: { gamesPlayed: number }) => s + r.gamesPlayed, 0);
    let seasonGames = 0;
    for (const s of seasons) {
      const { rows } = (await get(`/groups/${groupId}/ranking?seasonId=${s.id}`)).json();
      seasonGames += rows.reduce((acc: number, r: { gamesPlayed: number }) => acc + r.gamesPlayed, 0);
    }
    // Todos los partidos del demo caen en alguna temporada.
    expect(seasonGames).toBe(histGames);
    expect(await prisma.match.count({ where: { seasonId: null } })).toBe(0);
  });

  it('el torneo dio bonus a campeones y subcampeones', async () => {
    expect(await prisma.ratingChange.count({ where: { kind: 'TOURNAMENT_BONUS', seasonId: null } })).toBe(4);
  });

  it('la base no deja borrar un jugador con partidos (se desactivan)', async () => {
    const p = await prisma.player.findFirstOrThrow({ where: { displayName: 'Diego' } });
    await expect(prisma.player.delete({ where: { id: p.id } })).rejects.toThrow();
  });

  it('un grupo ajeno responde 404', async () => {
    expect((await get('/groups/no-existe/ranking')).statusCode).toBe(404);
  });
});
