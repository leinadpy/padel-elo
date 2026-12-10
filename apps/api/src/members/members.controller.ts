import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ClaimInput, CreateInviteInput, JoinGroupInput, type GroupRole } from '@padel-elo/shared';
import { CurrentMembership, CurrentUser, RequirePermission, type RequestUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MembersService } from './members.service';

@Controller('groups')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  /** Cualquier usuario con el código del grupo entra como PLAYER. */
  @Post('join')
  @HttpCode(200)
  join(@Body(new ZodValidationPipe(JoinGroupInput)) body: JoinGroupInput, @CurrentUser() user: RequestUser) {
    return this.members.join(user.id, body.code);
  }

  @Post(':groupId/invite-code')
  @RequirePermission('group.settings')
  @HttpCode(200)
  rotateCode(@Param('groupId') groupId: string) {
    return this.members.rotateCode(groupId);
  }

  @Get(':groupId/claims')
  @RequirePermission('group.view')
  claims(@Param('groupId') groupId: string, @CurrentUser() user: RequestUser, @CurrentMembership() m: { role: GroupRole }) {
    return this.members.claims(groupId, user.id, m.role);
  }

  @Post(':groupId/claims')
  @RequirePermission('player.claim.request')
  requestClaim(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(ClaimInput)) body: ClaimInput, @CurrentUser() user: RequestUser) {
    return this.members.requestClaim(groupId, user.id, body.playerId);
  }

  @Delete(':groupId/claims/:claimId')
  @RequirePermission('player.claim.request')
  @HttpCode(204)
  async cancelClaim(@Param('groupId') groupId: string, @Param('claimId') claimId: string, @CurrentUser() user: RequestUser) {
    await this.members.cancelClaim(groupId, user.id, claimId);
  }

  @Post(':groupId/claims/:claimId/approve')
  @RequirePermission('player.claim.decide')
  @HttpCode(204)
  async approve(@Param('groupId') groupId: string, @Param('claimId') claimId: string, @CurrentUser() user: RequestUser) {
    await this.members.decideClaim(groupId, user.id, claimId, true);
  }

  @Post(':groupId/claims/:claimId/reject')
  @RequirePermission('player.claim.decide')
  @HttpCode(204)
  async reject(@Param('groupId') groupId: string, @Param('claimId') claimId: string, @CurrentUser() user: RequestUser) {
    await this.members.decideClaim(groupId, user.id, claimId, false);
  }

  @Post(':groupId/players/:playerId/invites')
  @RequirePermission('player.invite')
  createInvite(
    @Param('groupId') groupId: string,
    @Param('playerId') playerId: string,
    @Body(new ZodValidationPipe(CreateInviteInput)) body: CreateInviteInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.members.createInvite(groupId, user.id, playerId, body ?? {});
  }

  @Delete(':groupId/players/:playerId/invites')
  @RequirePermission('player.invite')
  @HttpCode(204)
  async revokeInvites(@Param('groupId') groupId: string, @Param('playerId') playerId: string) {
    await this.members.revokeInvites(groupId, playerId);
  }
}

/** El link de invitación: lo abre alguien que todavía no es miembro, así que no lleva :groupId. */
@Controller('invites')
export class InvitesController {
  constructor(private readonly members: MembersService) {}

  @Get(':token')
  preview(@Param('token') token: string, @CurrentUser() user: RequestUser) {
    return this.members.previewInvite(user.id, token);
  }

  @Post(':token/accept')
  @HttpCode(200)
  accept(@Param('token') token: string, @CurrentUser() user: RequestUser) {
    return this.members.acceptInvite(user.id, token);
  }
}
