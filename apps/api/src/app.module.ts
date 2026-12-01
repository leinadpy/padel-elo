import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { PrismaModule } from './prisma/prisma.module';

@Controller()
class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({ imports: [PrismaModule, AuthModule], controllers: [HealthController] })
export class AppModule {}
