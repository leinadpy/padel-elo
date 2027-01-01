import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { GroupsController } from './groups/groups.controller';
import { GroupsService } from './groups/groups.service';
import { MatchesController } from './matches/matches.controller';
import { MatchesService } from './matches/matches.service';
import { InvitesController, MembersController } from './members/members.controller';
import { MembersService } from './members/members.service';
import { PlayersController } from './players/players.controller';
import { PlayersService } from './players/players.service';
import { PrismaModule } from './prisma/prisma.module';
import { SeasonsController } from './seasons/seasons.controller';
import { SeasonsService } from './seasons/seasons.service';
import { TournamentsController } from './tournaments/tournaments.controller';
import { TournamentsService } from './tournaments/tournaments.service';

@Controller()
class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [HealthController, GroupsController, MatchesController, MembersController, InvitesController, SeasonsController, TournamentsController, PlayersController],
  providers: [GroupsService, MatchesService, MembersService, SeasonsService, TournamentsService, PlayersService],
})
export class AppModule {}
