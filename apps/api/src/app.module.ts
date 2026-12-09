import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { GroupsController } from './groups/groups.controller';
import { GroupsService } from './groups/groups.service';
import { MatchesController } from './matches/matches.controller';
import { MatchesService } from './matches/matches.service';
import { PrismaModule } from './prisma/prisma.module';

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
  controllers: [HealthController, GroupsController, MatchesController],
  providers: [GroupsService, MatchesService],
})
export class AppModule {}
