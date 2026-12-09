import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CreateGroupInput, CreatePlayerInput } from '@padel-elo/shared';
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

  @Get(':groupId/seasons')
  @RequirePermission('group.view')
  seasons(@Param('groupId') groupId: string) {
    return this.groups.seasons(groupId);
  }

  /** ?seasonId=<id> para una temporada; sin él, el histórico. */
  @Get(':groupId/ranking')
  @RequirePermission('group.view')
  ranking(@Param('groupId') groupId: string, @Query('seasonId') seasonId: string | undefined, @CurrentUser() user: RequestUser) {
    return this.groups.ranking(groupId, user.id, seasonId || null);
  }
}
