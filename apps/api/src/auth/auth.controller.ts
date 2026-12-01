import { Body, Controller, Get, HttpCode, NotFoundException, Post } from '@nestjs/common';
import { LoginInput, RefreshInput, RegisterInput } from '@padel-elo/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DEMO_USER_EMAIL } from '../demo/seed-demo';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type RequestUser } from './decorators';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('register')
  register(@Body(new ZodValidationPipe(RegisterInput)) body: RegisterInput) {
    return this.auth.register(body);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body(new ZodValidationPipe(LoginInput)) body: LoginInput) {
    return this.auth.login(body);
  }

  /** Entra como el usuario del grupo demo, sin cuenta (solo lectura). */
  @Public()
  @Post('demo')
  @HttpCode(200)
  async demo() {
    const user = await this.prisma.user.findUnique({ where: { email: DEMO_USER_EMAIL } });
    if (!user) throw new NotFoundException('El demo no está cargado');
    return this.auth.loginAs(user.id);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(RefreshInput)) body: RefreshInput) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodValidationPipe(RefreshInput)) body: RefreshInput) {
    await this.auth.logout(body.refreshToken);
  }

  @Get('me')
  me(@CurrentUser() user: RequestUser) {
    return this.auth.me(user.id);
  }
}
