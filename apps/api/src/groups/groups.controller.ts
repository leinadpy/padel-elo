import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CreateGroupInput, CreatePlayerInput, UpdateGroupEloInput, UpdateGroupInput } from '@padel-elo/shared';
import { CurrentUser, RequirePermission, type RequestUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GroupsService } from './groups.service';

@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  mine(@CurrentUser() user: RequestUser) {
    return this.groups.myGroups(user.id);
  }

  /** Cualquier usuario puede crear un grupo: queda como dueño y ADMIN, con su propio jugador. */
  @Post()
  create(@Body(new ZodValidationPipe(CreateGroupInput)) body: CreateGroupInput, @CurrentUser() user: RequestUser) {
    return this.groups.create(user.id, body);
  }

  @Patch(':groupId')
  @RequirePermission('group.settings')
  update(
    @Param('groupId') groupId: string,
    @Body(new ZodValidationPipe(UpdateGroupInput)) body: UpdateGroupInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.groups.update(user.id, groupId, body);
  }

  @Put(':groupId/elo-config')
  @RequirePermission('group.eloConfig')
  updateElo(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(UpdateGroupEloInput)) body: UpdateGroupEloInput) {
    return this.groups.updateElo(groupId, body);
  }

  /** Solo el dueño (se chequea adentro): ningún rol alcanza. */
  @Delete(':groupId')
  @RequirePermission('group.view')
  @HttpCode(204)
  remove(@Param('groupId') groupId: string, @CurrentUser() user: RequestUser) {
    return this.groups.remove(user.id, groupId);
  }

  @Get(':groupId/players')
  @RequirePermission('group.view')
  players(@Param('groupId') groupId: string) {
    return this.groups.players(groupId);
  }

  @Post(':groupId/players')
  @RequirePermission('player.create')
  createPlayer(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(CreatePlayerInput)) body: CreatePlayerInput) {
    return this.groups.createPlayer(groupId, body);
  }

  /** ?seasonId=<id> para una temporada; sin él, el histórico. */
  @Get(':groupId/ranking')
  @RequirePermission('group.view')
  ranking(@Param('groupId') groupId: string, @Query('seasonId') seasonId: string | undefined, @CurrentUser() user: RequestUser) {
    return this.groups.ranking(groupId, user.id, seasonId || null);
  }
}
