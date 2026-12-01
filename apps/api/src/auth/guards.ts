import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { can, type GroupRole, type Permission } from '@padel-elo/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { IS_PUBLIC, PERMISSION } from './decorators';

/** Global: toda ruta exige un access token válido salvo las marcadas con @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Falta el token');
    const payload = await this.auth.verifyAccess(token);
    req.user = { id: payload.sub };
    return true;
  }
}

/** Solo lectura en el grupo demo: estos permisos están permitidos ahí. */
const DEMO_ALLOWED: Permission[] = ['group.view'];

/**
 * Global: si la ruta tiene @RequirePermission, busca la membresía del usuario en :groupId
 * y valida el rol contra ROLES.md. Responde 404 a quien no es miembro, para no revelar grupos.
 */
@Injectable()
export class GroupAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(PERMISSION, [ctx.getHandler(), ctx.getClass()]);
    if (!permission) return true;
    const req = ctx.switchToHttp().getRequest();
    const groupId: string | undefined = req.params?.groupId;
    if (!groupId || !req.user) throw new NotFoundException('Grupo no encontrado');

    const membership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: req.user.id } },
      include: { group: { select: { isDemo: true, ownerId: true } } },
    });
    if (!membership) throw new NotFoundException('Grupo no encontrado');
    if (membership.group.isDemo && !DEMO_ALLOWED.includes(permission)) {
      throw new ForbiddenException('El grupo demo es de solo lectura');
    }
    if (!can(membership.role as GroupRole, permission)) {
      throw new ForbiddenException('No tenés permiso para esta acción');
    }
    req.membership = membership;
    return true;
  }
}
