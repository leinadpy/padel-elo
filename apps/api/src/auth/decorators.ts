import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@padel-elo/shared';

export const IS_PUBLIC = 'isPublic';
/** La ruta no exige sesión. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const PERMISSION = 'permission';
/** Exige un permiso de ROLES.md sobre el grupo del parámetro :groupId. */
export const RequirePermission = (p: Permission) => SetMetadata(PERMISSION, p);

export interface RequestUser {
  id: string;
}

/** Usuario autenticado (lo pone el AuthGuard). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** Membresía del usuario en el grupo de la ruta (la pone el GroupAccessGuard). */
export const CurrentMembership = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().membership;
});
