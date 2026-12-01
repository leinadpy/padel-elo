import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, RequirePermission, type RequestUser } from '../auth/decorators';
import { GroupsService } from './groups.service';

@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  mine(@CurrentUser() user: RequestUser) {
    return this.groups.myGroups(user.id);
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
