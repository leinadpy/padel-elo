import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { SeasonInput } from '@padel-elo/shared';
import { RequirePermission } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SeasonsService } from './seasons.service';

@Controller('groups/:groupId')
export class SeasonsController {
  constructor(private readonly seasons: SeasonsService) {}

  @Get('seasons')
  @RequirePermission('group.view')
  list(@Param('groupId') groupId: string) {
    return this.seasons.list(groupId);
  }

  @Get('elo-config')
  @RequirePermission('group.view')
  eloConfig(@Param('groupId') groupId: string) {
    return this.seasons.groupEloConfig(groupId);
  }

  @Post('seasons')
  @RequirePermission('season.manage')
  create(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(SeasonInput)) body: SeasonInput) {
    return this.seasons.create(groupId, body);
  }

  @Patch('seasons/:seasonId')
  @RequirePermission('season.manage')
  update(
    @Param('groupId') groupId: string,
    @Param('seasonId') seasonId: string,
    @Body(new ZodValidationPipe(SeasonInput)) body: SeasonInput,
  ) {
    return this.seasons.update(groupId, seasonId, body);
  }

  @Delete('seasons/:seasonId')
  @RequirePermission('season.manage')
  @HttpCode(204)
  remove(@Param('groupId') groupId: string, @Param('seasonId') seasonId: string) {
    return this.seasons.remove(groupId, seasonId);
  }
}
