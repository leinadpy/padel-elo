import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

process.env.DATABASE_URL = 'postgresql://padel:padel@localhost:5432/padel_elo_test';

export async function createTestApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, prisma: app.get(PrismaService) };
}

/** Vacía todas las tablas entre tests. */
export async function resetDb(prisma: PrismaService) {
  const rows = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    "select tablename from pg_tables where schemaname = 'public' and tablename <> '_prisma_migrations'",
  );
  await prisma.$executeRawUnsafe(`truncate ${rows.map((r) => `"${r.tablename}"`).join(', ')} cascade`);
}
