import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthResponse, AuthTokens, AuthUser, LoginInput, RegisterInput } from '@padel-elo/shared';
import { PrismaService } from '../prisma/prisma.service';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AccessPayload {
  sub: string;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// Hash válido de una contraseña que nadie conoce: igualamos el tiempo de respuesta
// cuando el email no existe, para no revelar qué cuentas hay.
let dummyHash: Promise<string> | null = null;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw new ConflictException('Ya existe una cuenta con ese email');
    const user = await this.prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash: await hash(input.password) },
    });
    return { user: toAuthUser(user), ...(await this.issueTokens(user.id)) };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user?.passwordHash) {
      dummyHash ??= hash(randomBytes(16).toString('hex'));
      await verify(await dummyHash, input.password);
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }
    if (!(await verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }
    return { user: toAuthUser(user), ...(await this.issueTokens(user.id)) };
  }

  /** Inicia sesión sin contraseña. Solo para flujos de confianza (usuario demo). */
  async loginAs(userId: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return { user: toAuthUser(user), ...(await this.issueTokens(user.id)) };
  }

  /**
   * Rota el refresh token. Si llega uno ya revocado, alguien lo copió: se revocan
   * todas las sesiones del usuario (REUSE) y se exige volver a iniciar sesión.
   */
  async refresh(refreshToken: string): Promise<AuthTokens> {
    const tokenHash = sha256(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored) throw new UnauthorizedException('Sesión inválida');

    if (stored.revokedAt) {
      if (stored.revokedReason === 'ROTATED') {
        await this.revokeAll(stored.userId, 'REUSE');
      }
      throw new UnauthorizedException('Sesión inválida');
    }
    if (stored.expiresAt <= new Date()) throw new UnauthorizedException('Sesión vencida');

    // Revocación condicional: si dos pedidos usan el mismo token a la vez, solo uno gana.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'ROTATED' },
    });
    if (count === 0) {
      await this.revokeAll(stored.userId, 'REUSE');
      throw new UnauthorizedException('Sesión inválida');
    }
    return this.issueTokens(stored.userId);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return toAuthUser(user);
  }

  async verifyAccess(token: string): Promise<AccessPayload> {
    try {
      return await this.jwt.verifyAsync<AccessPayload>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o vencido');
    }
  }

  private async issueTokens(userId: string): Promise<AuthTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: { userId, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
    });
    const accessToken = await this.jwt.signAsync({ sub: userId } satisfies AccessPayload);
    return { accessToken, expiresIn: ACCESS_TTL_SECONDS, refreshToken };
  }

  private async revokeAll(userId: string, reason: 'REUSE' | 'LOGOUT') {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}

function toAuthUser(u: { id: string; email: string; name: string; avatarUrl: string | null }): AuthUser {
  return { id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl };
}
