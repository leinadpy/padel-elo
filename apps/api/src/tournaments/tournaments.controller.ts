import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { DrawInput, SlotResultInput, TournamentInput } from '@padel-elo/shared';
import { CurrentUser, RequirePermission, type RequestUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { TournamentsService } from './tournaments.service';

@Controller('groups/:groupId/tournaments')
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Get()
  @RequirePermission('group.view')
  list(@Param('groupId') groupId: string) {
    return this.tournaments.list(groupId);
  }

  @Get(':id')
  @RequirePermission('group.view')
  get(@Param('groupId') groupId: string, @Param('id') id: string) {
    return this.tournaments.get(groupId, id);
  }

  @Post()
  @RequirePermission('tournament.manage')
  create(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(TournamentInput)) body: TournamentInput, @CurrentUser() user: RequestUser) {
    return this.tournaments.create(groupId, user.id, body);
  }

  @Patch(':id')
  @RequirePermission('tournament.manage')
  update(@Param('groupId') groupId: string, @Param('id') id: string, @Body(new ZodValidationPipe(TournamentInput)) body: TournamentInput) {
    return this.tournaments.update(groupId, id, body);
  }

  @Delete(':id')
  @RequirePermission('tournament.manage')
  @HttpCode(204)
  remove(@Param('groupId') groupId: string, @Param('id') id: string) {
    return this.tournaments.remove(groupId, id);
  }

  @Post(':id/draw')
  @RequirePermission('tournament.manage')
  @HttpCode(200)
  draw(
    @Param('groupId') groupId: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DrawInput)) body: DrawInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.tournaments.draw(groupId, id, user.id, body);
  }

  @Put(':id/slots/:slotId/result')
  @RequirePermission('tournament.manage')
  result(
    @Param('groupId') groupId: string,
    @Param('id') id: string,
    @Param('slotId') slotId: string,
    @Body(new ZodValidationPipe(SlotResultInput)) body: SlotResultInput,
    @CurrentUser() user: RequestUser,
  ) {
    return this.tournaments.result(groupId, id, slotId, user.id, body);
  }

  @Post(':id/cancel')
  @RequirePermission('tournament.manage')
  @HttpCode(200)
  cancel(@Param('groupId') groupId: string, @Param('id') id: string) {
    return this.tournaments.cancel(groupId, id);
  }
}
