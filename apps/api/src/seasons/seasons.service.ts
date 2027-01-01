import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addDays,
  dayInZone,
  parseEloConfig,
  startOfDayInZone,
  type EloConfig,
  type SeasonInput,
  type SeasonResetMode,
  type SeasonSummary,
} from '@padel-elo/shared';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { recalculateGroup } from '../ratings/recalculate';

type Tx = Prisma.TransactionClient;

@Injectable()
export class SeasonsService {
  constructor(private readonly prisma: PrismaService) {}

  /** La más reciente primero. */
  async list(groupId: string, now = new Date()): Promise<SeasonSummary[]> {
    const group = await this.prisma.group.findUniqueOrThrow({ where: { id: groupId }, select: { timezone: true } });
    const seasons = await this.prisma.season.findMany({
      where: { groupId },
      orderBy: { startDate: 'desc' },
      include: { _count: { select: { matches: true } } },
    });
    return seasons.map((s) => ({
      id: s.id,
      name: s.name,
      startDate: s.startDate.toISOString(),
      endDate: s.endDate.toISOString(),
      startDay: dayInZone(s.startDate, group.timezone),
      endDay: dayInZone(new Date(s.endDate.getTime() - 1), group.timezone),
      resetMode: s.resetMode as SeasonResetMode,
      current: s.startDate <= now && now < s.endDate,
      eloConfig: parseEloConfig(s.eloConfig),
      matchCount: s._count.matches,
    }));
  }

  /** Configuración del histórico: es la sugerencia para una temporada nueva. */
  async groupEloConfig(groupId: string): Promise<EloConfig> {
    const group = await this.prisma.group.findUniqueOrThrow({ where: { id: groupId }, select: { eloConfig: true } });
    return parseEloConfig(group.eloConfig);
  }

  async create(groupId: string, input: SeasonInput): Promise<SeasonSummary> {
    const id = await this.prisma.$transaction(
      async (tx) => {
        const data = await this.prepare(tx, groupId, input, null);
        const season = await tx.season.create({ data: { groupId, ...data } });
        await recalculateGroup(tx, groupId);
        return season.id;
      },
      { timeout: 60_000 },
    );
    return this.one(groupId, id);
  }

  async update(groupId: string, seasonId: string, input: SeasonInput): Promise<SeasonSummary> {
    await this.prisma.$transaction(
      async (tx) => {
        const current = await tx.season.findFirst({ where: { id: seasonId, groupId } });
        if (!current) throw new NotFoundException('Temporada no encontrada');
        const data = await this.prepare(tx, groupId, input, seasonId);
        await tx.season.update({ where: { id: seasonId }, data });
        // Cambiar solo el nombre no mueve ningún rating.
        const affectsRatings =
          current.startDate.getTime() !== data.startDate.getTime() ||
          current.endDate.getTime() !== data.endDate.getTime() ||
          current.resetMode !== data.resetMode ||
          JSON.stringify(parseEloConfig(current.eloConfig)) !== JSON.stringify(data.eloConfig);
        if (affectsRatings) await recalculateGroup(tx, groupId);
      },
      { timeout: 60_000 },
    );
    return this.one(groupId, seasonId);
  }

  /** Los partidos quedan; solo dejan de contar para esa temporada. */
  async remove(groupId: string, seasonId: string): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const { count } = await tx.season.deleteMany({ where: { id: seasonId, groupId } });
        if (!count) throw new NotFoundException('Temporada no encontrada');
        await recalculateGroup(tx, groupId);
      },
      { timeout: 60_000 },
    );
  }

  private async one(groupId: string, seasonId: string) {
    return (await this.list(groupId)).find((s) => s.id === seasonId)!;
  }

  /** Pasa los días a instantes en la zona del grupo y rechaza superposiciones. */
  private async prepare(tx: Tx, groupId: string, input: SeasonInput, exceptId: string | null) {
    // Mismo lock que el recálculo: dos altas simultáneas no pueden superponerse.
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${groupId}))`;
    const { timezone } = await tx.group.findUniqueOrThrow({ where: { id: groupId }, select: { timezone: true } });
    const startDate = startOfDayInZone(input.startDay, timezone);
    const endDate = startOfDayInZone(addDays(input.endDay, 1), timezone);
    const clash = await tx.season.findFirst({
      where: { groupId, id: exceptId ? { not: exceptId } : undefined, startDate: { lt: endDate }, endDate: { gt: startDate } },
      select: { name: true },
    });
    if (clash) throw new ConflictException(`Se superpone con "${clash.name}"`);
    return { name: input.name, startDate, endDate, resetMode: input.resetMode, eloConfig: input.eloConfig };
  }
}
