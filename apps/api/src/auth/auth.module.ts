import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { ACCESS_TTL_SECONDS, AuthService } from './auth.service';
import { AuthGuard, GroupAccessGuard } from './guards';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_ACCESS_SECRET;
        if (!secret || secret === 'cambiar') {
          if (process.env.NODE_ENV === 'production') throw new Error('Falta JWT_ACCESS_SECRET');
        }
        return { secret: secret ?? 'dev-secret', signOptions: { expiresIn: ACCESS_TTL_SECONDS } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    // El orden importa: primero se autentica, después se chequea el rol en el grupo.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: GroupAccessGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
