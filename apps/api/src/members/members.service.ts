import { ConflictException, ForbiddenException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import {
  can,
  INVITE_LINK_PREFIX,
  type ClaimSummary,
  type CreateInviteInput,
  type GroupRole,
  type GroupSummary,
  type InviteCreated,
  type InvitePreview,
  type MemberSummary,
} from '@padel-elo/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client';
import { activeInvite, GroupsService, inviteCode } from '../groups/groups.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const INVITE_TTL_DAYS = 7;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const isUniqueViolation = (e: unknown) => (e as { code?: string }).code === 'P2002';

type Tx = Prisma.TransactionClient;

/**
 * Cómo entra la gente a un grupo y se vincula con su jugador (ROLES.md §3):
 * código del grupo, invitación del admin a un jugador puntual, o reclamo "Soy yo" que aprueba un admin.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groups: GroupsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Código del grupo ----------

  /** Entra como PLAYER. Si ya era miembro no cambia nada. El demo no se une por código. */
  async join(userId: string, code: string): Promise<GroupSummary> {
    const group = await this.prisma.group.findUnique({ where: { inviteCode: code } });
    if (!group || group.isDemo) throw new NotFoundException('No hay ningún grupo con ese código');
    await this.prisma.groupMember.upsert({
      where: { groupId_userId: { groupId: group.id, userId } },
      create: { groupId: group.id, userId, role: 'PLAYER' },
      update: {},
    });
    return (await this.groups.myGroups(userId, group.id))[0];
  }

  /** Genera un código nuevo: el anterior deja de servir. */
  async rotateCode(groupId: string): Promise<{ inviteCode: string }> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const g = await this.prisma.group.update({ where: { id: groupId }, data: { inviteCode: inviteCode() } });
        return { inviteCode: g.inviteCode };
      } catch (e) {
        if (isUniqueViolation(e)) continue;
        throw e;
      }
    }
    throw new ConflictException('No se pudo generar un código, probá de nuevo');
  }

  // ---------- Reclamos "Soy yo" ----------

  /** Un ADMIN ve todos los pendientes; el resto, solo el suyo. */
  async claims(groupId: string, userId: string, role: GroupRole): Promise<ClaimSummary[]> {
    const all = can(role, 'player.claim.decide');
    const claims = await this.prisma.playerClaim.findMany({
      where: { groupId, status: 'PENDING', ...(!all && { userId }) },
      include: { player: { select: { displayName: true } }, user: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return claims.map((c) => ({
      id: c.id,
      playerId: c.playerId,
      playerName: c.player.displayName,
      userName: c.user.name,
      createdAt: c.createdAt.toISOString(),
      mine: c.userId === userId,
    }));
  }

  async requestClaim(groupId: string, userId: string, playerId: string): Promise<ClaimSummary> {
    await this.assertHasNoPlayer(this.prisma, groupId, userId);
    const player = await this.linkablePlayer(this.prisma, groupId, playerId);
    const pending = await this.prisma.playerClaim.findFirst({ where: { groupId, status: 'PENDING', OR: [{ userId }, { playerId }] } });
    if (pending?.userId === userId) throw new ConflictException('Ya tenés un pedido pendiente en este grupo');
    if (pending) throw new ConflictException(`Alguien más ya pidió ser ${player.displayName}`);
    try {
      const c = await this.prisma.playerClaim.create({
        data: { groupId, playerId, userId },
        include: { user: { select: { name: true } } },
      });
      this.notifications.claimRequested(groupId, c.id);
      return { id: c.id, playerId, playerName: player.displayName, userName: c.user.name, createdAt: c.createdAt.toISOString(), mine: true };
    } catch (e) {
      // Índices parciales: otro pedido pendiente entró en paralelo.
      if (isUniqueViolation(e)) throw new ConflictException('Ya hay un pedido pendiente para ese jugador');
      throw e;
    }
  }

  async cancelClaim(groupId: string, userId: string, claimId: string) {
    const { count } = await this.prisma.playerClaim.updateMany({
      where: { id: claimId, groupId, userId, status: 'PENDING' },
      data: { status: 'CANCELLED', decidedAt: new Date() },
    });
    if (!count) throw new NotFoundException('No hay un pedido pendiente con ese id');
  }

  async decideClaim(groupId: string, adminId: string, claimId: string, approve: boolean) {
    await this.prisma.$transaction(async (tx) => {
      const claim = await tx.playerClaim.findFirst({ where: { id: claimId, groupId, status: 'PENDING' } });
      if (!claim) throw new NotFoundException('No hay un pedido pendiente con ese id');
      const decided = { decidedById: adminId, decidedAt: new Date() };
      if (!approve) {
        await tx.playerClaim.update({ where: { id: claim.id }, data: { status: 'REJECTED', ...decided } });
        return;
      }
      const member = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: claim.userId } } });
      if (!member) throw new ConflictException('Esa persona ya no está en el grupo');
      await this.link(tx, groupId, claim.playerId, claim.userId);
      // link() canceló los pedidos del usuario, este incluido: lo marco aprobado.
      await tx.playerClaim.update({ where: { id: claim.id }, data: { status: 'APPROVED', ...decided } });
    });
    this.notifications.claimDecided(groupId, claimId);
  }

  // ---------- Invitaciones a un jugador ----------

  /** Una sola invitación vigente por jugador: crear otra revoca la anterior. */
  async createInvite(groupId: string, adminId: string, playerId: string, input: CreateInviteInput): Promise<InviteCreated> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 3600 * 1000);
    const player = await this.prisma.$transaction(async (tx) => {
      const player = await this.linkablePlayer(tx, groupId, playerId);
      await tx.playerInvite.updateMany({ where: { playerId, ...activeInvite() }, data: { revokedAt: new Date() } });
      await tx.playerInvite.create({
        data: { groupId, playerId, tokenHash: sha256(token), email: input.email ?? null, createdById: adminId, expiresAt },
      });
      return player;
    });
    return { token, link: INVITE_LINK_PREFIX + token, expiresAt: expiresAt.toISOString(), playerName: player.displayName };
  }

  async revokeInvites(groupId: string, playerId: string) {
    await this.prisma.playerInvite.updateMany({ where: { groupId, playerId, ...activeInvite() }, data: { revokedAt: new Date() } });
  }

  async previewInvite(userId: string, token: string): Promise<InvitePreview> {
    const invite = await this.usableInvite(this.prisma, userId, token);
    const member = await this.prisma.groupMember.findUnique({ where: { groupId_userId: { groupId: invite.groupId, userId } } });
    return {
      groupId: invite.groupId,
      groupName: invite.group.name,
      playerName: invite.player.displayName,
      expiresAt: invite.expiresAt.toISOString(),
      alreadyMember: !!member,
    };
  }

  /** Vincula sin aprobación extra; si no era miembro, entra como PLAYER. */
  async acceptInvite(userId: string, token: string): Promise<GroupSummary> {
    const groupId = await this.prisma.$transaction(async (tx) => {
      const invite = await this.usableInvite(tx, userId, token);
      await tx.groupMember.upsert({
        where: { groupId_userId: { groupId: invite.groupId, userId } },
        create: { groupId: invite.groupId, userId, role: 'PLAYER' },
        update: {},
      });
      // Antes de link(), que revoca las invitaciones todavía abiertas del jugador.
      await tx.playerInvite.update({ where: { id: invite.id }, data: { acceptedById: userId, acceptedAt: new Date() } });
      await this.link(tx, invite.groupId, invite.playerId, userId);
      return invite.groupId;
    });
    return (await this.groups.myGroups(userId, groupId))[0];
  }

  // ---------- Miembros ----------

  /** Admins primero, después colaboradores y jugadores; por nombre dentro de cada rol. */
  async members(groupId: string, userId: string): Promise<MemberSummary[]> {
    const group = await this.prisma.group.findUniqueOrThrow({ where: { id: groupId }, select: { ownerId: true } });
    const [members, players] = await Promise.all([
      this.prisma.groupMember.findMany({ where: { groupId }, include: { user: { select: { name: true } } } }),
      this.prisma.player.findMany({ where: { groupId, userId: { not: null } }, select: { id: true, displayName: true, userId: true } }),
    ]);
    const playerBy = new Map(players.map((p) => [p.userId, p]));
    const order: Record<GroupRole, number> = { ADMIN: 0, COLLABORATOR: 1, PLAYER: 2 };
    return members
      .map((m) => ({
        userId: m.userId,
        name: m.user.name,
        role: m.role as GroupRole,
        joinedAt: m.joinedAt.toISOString(),
        playerId: playerBy.get(m.userId)?.id ?? null,
        playerName: playerBy.get(m.userId)?.displayName ?? null,
        isOwner: m.userId === group.ownerId,
        isMe: m.userId === userId,
      }))
      .sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name, 'es'));
  }

  async updateRole(groupId: string, targetId: string, role: GroupRole) {
    await this.prisma.$transaction(async (tx) => {
      const member = await this.lockedMember(tx, groupId, targetId);
      if (member.group.ownerId === targetId && role !== 'ADMIN') throw new ConflictException('El dueño del grupo siempre es admin');
      if (member.role === 'ADMIN' && role !== 'ADMIN') await this.assertAnotherAdmin(tx, groupId, targetId);
      await tx.groupMember.update({ where: { id: member.id }, data: { role } });
    });
  }

  /**
   * Solo el dueño. El nuevo dueño queda como ADMIN (si no lo era); el anterior sigue como ADMIN
   * y a partir de ahí se lo puede degradar o sacar como a cualquiera.
   */
  async transferOwnership(groupId: string, ownerId: string, targetId: string) {
    await this.prisma.$transaction(async (tx) => {
      const target = await this.lockedMember(tx, groupId, targetId);
      if (target.group.ownerId !== ownerId) throw new ForbiddenException('Solo el dueño puede pasar el grupo');
      if (target.group.isDemo) throw new ForbiddenException('El grupo demo es de solo lectura');
      if (targetId === ownerId) throw new ConflictException('Ya sos el dueño');
      await tx.groupMember.update({ where: { id: target.id }, data: { role: 'ADMIN' } });
      await tx.group.update({ where: { id: groupId }, data: { ownerId: targetId } });
    });
    this.notifications.send(async () => {
      const g = await this.prisma.group.findUnique({ where: { id: groupId }, select: { name: true } });
      return g ? [{ userId: targetId, title: g.name, body: 'Ahora el grupo es tuyo: podés borrarlo o pasárselo a otra persona.', data: { kind: 'group', groupId } }] : [];
    });
  }

  /** Expulsión (por un ADMIN) o salida voluntaria. El jugador queda, sin cuenta, para no romper el historial. */
  async removeMember(groupId: string, targetId: string) {
    await this.prisma.$transaction(async (tx) => {
      const member = await this.lockedMember(tx, groupId, targetId);
      if (member.group.ownerId === targetId) throw new ConflictException('El dueño no puede salir del grupo');
      if (member.role === 'ADMIN') await this.assertAnotherAdmin(tx, groupId, targetId);
      await tx.player.updateMany({ where: { groupId, userId: targetId }, data: { userId: null } });
      await tx.playerClaim.updateMany({ where: { groupId, userId: targetId, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: new Date() } });
      await tx.groupMember.delete({ where: { id: member.id } });
    });
  }

  // ---------- Internos ----------

  /** Serializa los cambios de roles del grupo: dos admins degradándose a la vez no dejan el grupo sin admin. */
  private async lockedMember(tx: Tx, groupId: string, userId: string) {
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${'members:' + groupId}))`;
    const member = await tx.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      include: { group: { select: { ownerId: true, isDemo: true } } },
    });
    if (!member) throw new NotFoundException('No es miembro del grupo');
    return member;
  }

  private async assertAnotherAdmin(tx: Tx, groupId: string, exceptUserId: string) {
    const others = await tx.groupMember.count({ where: { groupId, role: 'ADMIN', userId: { not: exceptUserId } } });
    if (!others) throw new ConflictException('El grupo tiene que quedar con al menos un admin');
  }

  private async usableInvite(db: Tx, userId: string, token: string) {
    const invite = await db.playerInvite.findUnique({
      where: { tokenHash: sha256(token) },
      include: { group: { select: { name: true } }, player: { select: { displayName: true, userId: true, active: true } } },
    });
    if (!invite) throw new NotFoundException('La invitación no existe');
    if (invite.acceptedAt || invite.player.userId) throw new GoneException('Esta invitación ya se usó');
    if (invite.revokedAt || !invite.player.active) throw new GoneException('Esta invitación fue cancelada');
    if (invite.expiresAt <= new Date()) throw new GoneException('Esta invitación venció; pedile una nueva al admin');
    if (invite.email) {
      const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
      if (user.email.toLowerCase() !== invite.email) throw new ForbiddenException('Esta invitación es para otra cuenta');
    }
    await this.assertHasNoPlayer(db, invite.groupId, userId);
    return invite;
  }

  private async assertHasNoPlayer(db: Tx, groupId: string, userId: string) {
    const mine = await db.player.findFirst({ where: { groupId, userId } });
    if (mine) throw new ConflictException(`Ya sos ${mine.displayName} en este grupo`);
  }

  private async linkablePlayer(db: Tx, groupId: string, playerId: string) {
    const player = await db.player.findFirst({ where: { id: playerId, groupId, active: true } });
    if (!player) throw new NotFoundException('Jugador no encontrado');
    if (player.userId) throw new ConflictException(`${player.displayName} ya tiene una cuenta vinculada`);
    return player;
  }

  /**
   * Setea Player.userId solo si sigue libre, y cierra lo que queda colgado:
   * otros pedidos sobre el jugador, los pedidos del usuario y las invitaciones del jugador.
   */
  private async link(tx: Tx, groupId: string, playerId: string, userId: string) {
    try {
      const { count } = await tx.player.updateMany({ where: { id: playerId, groupId, userId: null, active: true }, data: { userId } });
      if (!count) throw new ConflictException('Ese jugador ya tiene una cuenta vinculada');
    } catch (e) {
      // @@unique([groupId, userId]): el usuario ya quedó vinculado a otro jugador en paralelo.
      if (isUniqueViolation(e)) throw new ConflictException('Esa persona ya tiene un jugador en este grupo');
      throw e;
    }
    const now = new Date();
    await tx.playerClaim.updateMany({ where: { playerId, status: 'PENDING', userId: { not: userId } }, data: { status: 'REJECTED', decidedAt: now } });
    await tx.playerClaim.updateMany({ where: { groupId, userId, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: now } });
    await tx.playerInvite.updateMany({ where: { playerId, ...activeInvite(now) }, data: { revokedAt: now } });
  }
}
