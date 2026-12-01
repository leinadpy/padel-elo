import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Email inválido'));

export const RegisterInput = z.object({
  email,
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(200),
  name: z.string().trim().min(1, 'Falta el nombre').max(80),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email,
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const RefreshInput = z.object({ refreshToken: z.string().min(20).max(200) });
export type RefreshInput = z.infer<typeof RefreshInput>;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface AuthTokens {
  accessToken: string;
  /** Segundos hasta que vence el access token. */
  expiresIn: number;
  refreshToken: string;
}

export interface AuthResponse extends AuthTokens {
  user: AuthUser;
}
