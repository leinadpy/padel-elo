import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { UpdatePlayerInput } from '@padel-elo/shared';
import { RequirePermission } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PlayersService } from './players.service';

@Controller('groups/:groupId')
export class PlayersController {
  constructor(private readonly players: PlayersService) {}

  @Get('inactive-players')
  @RequirePermission('player.edit')
  inactive(@Param('groupId') groupId: string) {
    return this.players.inactive(groupId);
  }

  @Get('players/:playerId/profile')
  @RequirePermission('group.view')
  profile(@Param('groupId') groupId: string, @Param('playerId') playerId: string) {
    return this.players.profile(groupId, playerId);
  }

  @Patch('players/:playerId')
  @RequirePermission('player.edit')
  update(@Param('groupId') groupId: string, @Param('playerId') playerId: string, @Body(new ZodValidationPipe(UpdatePlayerInput)) body: UpdatePlayerInput) {
    return this.players.update(groupId, playerId, body);
  }
}
