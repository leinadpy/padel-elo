import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { MatchInput } from '@padel-elo/shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission, type RequestUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MatchesService } from './matches.service';

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  before: z.coerce.date().optional(),
  beforeId: z.string().min(1).optional(),
});
type ListQuery = z.infer<typeof ListQuery>;

@Controller('groups/:groupId/matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get()
  @RequirePermission('group.view')
  list(@Param('groupId') groupId: string, @Query(new ZodValidationPipe(ListQuery)) query: ListQuery) {
    return this.matches.list(groupId, query);
  }

  @Get(':matchId')
  @RequirePermission('group.view')
  get(@Param('groupId') groupId: string, @Param('matchId') matchId: string) {
    return this.matches.get(groupId, matchId);
  }

  @Post()
  @RequirePermission('match.write')
  create(
    @Param('groupId') groupId: string,
    @Body(new ZodValidationPipe(MatchInput)) body: MatchInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.matches.create(groupId, user.id, body);
  }

  @Put(':matchId')
  @RequirePermission('match.write')
  update(
    @Param('groupId') groupId: string,
    @Param('matchId') matchId: string,
    @Body(new ZodValidationPipe(MatchInput)) body: MatchInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.matches.update(groupId, matchId, user.id, body);
  }

  @Delete(':matchId')
  @RequirePermission('match.write')
  @HttpCode(204)
  async remove(@Param('groupId') groupId: string, @Param('matchId') matchId: string) {
    await this.matches.remove(groupId, matchId);
  }
}
