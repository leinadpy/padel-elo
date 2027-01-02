import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ClaimInput, CreateInviteInput, JoinGroupInput, TransferOwnershipInput, UpdateMemberInput, type GroupRole } from '@padel-elo/shared';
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

  @Get(':groupId/members')
  @RequirePermission('group.view')
  list(@Param('groupId') groupId: string, @CurrentUser() user: RequestUser) {
    return this.members.members(groupId, user.id);
  }

  @Patch(':groupId/members/:userId')
  @RequirePermission('member.manage')
  @HttpCode(204)
  async updateRole(
    @Param('groupId') groupId: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(UpdateMemberInput)) body: UpdateMemberInput,
  ) {
    await this.members.updateRole(groupId, userId, body.role);
  }

  @Delete(':groupId/members/:userId')
  @RequirePermission('member.manage')
  @HttpCode(204)
  async expel(@Param('groupId') groupId: string, @Param('userId') userId: string) {
    await this.members.removeMember(groupId, userId);
  }

  /** Cualquier miembro puede irse, salvo el dueño. El demo no se abandona: se sale cerrando sesión. */
  @Post(':groupId/leave')
  @RequirePermission('group.view')
  @HttpCode(204)
  async leave(@Param('groupId') groupId: string, @CurrentUser() user: RequestUser, @CurrentMembership() m: { group: { isDemo: boolean } }) {
    if (m.group.isDemo) throw new ForbiddenException('El grupo demo es de solo lectura');
    await this.members.removeMember(groupId, user.id);
  }

  /** Solo el dueño (se chequea adentro): ningún rol alcanza. */
  @Post(':groupId/transfer')
  @RequirePermission('group.view')
  @HttpCode(204)
  async transfer(
    @Param('groupId') groupId: string,
    @Body(new ZodValidationPipe(TransferOwnershipInput)) body: TransferOwnershipInput,
    @CurrentUser() user: RequestUser,
  ) {
    await this.members.transferOwnership(groupId, user.id, body.userId);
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
