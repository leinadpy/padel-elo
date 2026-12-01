import { execSync } from 'node:child_process';
import { Client } from 'pg';

/** Crea la base de test (si falta) y le aplica las migraciones. Requiere `pnpm db:up`. */
export default async function setup() {
  const base = process.env.DATABASE_URL ?? 'postgresql://padel:padel@localhost:5432/padel_elo';
  const url = new URL(base);
  url.pathname = '/padel_elo_test';
  process.env.DATABASE_URL = url.toString();

  const admin = new Client({ connectionString: base });
  await admin.connect();
  const { rowCount } = await admin.query("select 1 from pg_database where datname = 'padel_elo_test'");
  if (!rowCount) await admin.query('create database padel_elo_test');
  await admin.end();

  execSync('pnpm prisma migrate deploy', { stdio: 'pipe', env: { ...process.env } });
}
