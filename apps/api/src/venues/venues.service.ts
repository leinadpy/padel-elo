import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { VenueInput, VenueSummary } from '@padel-elo/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class VenuesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(groupId: string): Promise<VenueSummary[]> {
    const rows = await this.prisma.venue.findMany({
      where: { groupId },
      include: { _count: { select: { matches: true } } },
    });
    // Las más usadas primero: así el formulario de partido las muestra en orden útil.
    return rows
      .map((v) => ({ id: v.id, name: v.name, address: v.address, matchCount: v._count.matches }))
      .sort((a, b) => b.matchCount - a.matchCount || a.name.localeCompare(b.name, 'es'));
  }

  async create(groupId: string, input: VenueInput): Promise<VenueSummary> {
    await this.assertFreeName(groupId, input.name);
    const v = await this.prisma.venue.create({ data: { groupId, name: input.name, address: input.address } });
    return { id: v.id, name: v.name, address: v.address, matchCount: 0 };
  }

  async update(groupId: string, venueId: string, input: VenueInput): Promise<VenueSummary> {
    await this.find(groupId, venueId);
    await this.assertFreeName(groupId, input.name, venueId);
    await this.prisma.venue.update({ where: { id: venueId }, data: { name: input.name, address: input.address } });
    return (await this.list(groupId)).find((v) => v.id === venueId)!;
  }

  /** Los partidos que se jugaron ahí quedan, sin cancha (onDelete: SetNull). */
  async remove(groupId: string, venueId: string) {
    await this.find(groupId, venueId);
    await this.prisma.venue.delete({ where: { id: venueId } });
  }

  private async find(groupId: string, venueId: string) {
    const v = await this.prisma.venue.findFirst({ where: { id: venueId, groupId } });
    if (!v) throw new NotFoundException('Cancha no encontrada');
    return v;
  }

  private async assertFreeName(groupId: string, name: string, exceptId?: string) {
    const clash = await this.prisma.venue.findFirst({
      where: { groupId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (clash) throw new ConflictException(`Ya hay una cancha llamada "${clash.name}"`);
  }
}
