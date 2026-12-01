import type { AuthResponse, AuthTokens } from '@padel-elo/shared';
import Constants from 'expo-constants';
import { tokenStore } from './token-store';

/**
 * URL de la API. En desarrollo se deduce de la IP de la PC que sirve el bundle de Expo,
 * así funciona igual en el emulador y en un celular en la misma red Wi-Fi.
 * Se puede forzar con EXPO_PUBLIC_API_URL.
 */
function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:3000`;
}
export const API_URL = resolveApiUrl();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Estado de la sesión en memoria. El refresh token vive en tokenStore. */
let accessToken: string | null = null;
let onSignedOut: (() => void) | null = null;
/** Un solo refresh a la vez: la API trata dos refresh simultáneos con el mismo token como reuso. */
let refreshing: Promise<boolean> | null = null;

export function setSignedOutHandler(fn: () => void) {
  onSignedOut = fn;
}

export async function saveSession(tokens: AuthTokens) {
  accessToken = tokens.accessToken;
  await tokenStore.set(tokens.refreshToken);
}

export async function clearSession() {
  accessToken = null;
  await tokenStore.clear();
}

async function raw(path: string, init: RequestInit = {}, token = accessToken): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = typeof body?.message === 'string' ? body.message : `Error ${res.status}`;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

/** Usa el refresh token guardado para conseguir un access token nuevo. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await tokenStore.get();
      if (!refreshToken) return false;
      const res = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null);
      if (!res.ok) {
        await clearSession();
        return false;
      }
      await saveSession(await res.json());
      return true;
    } catch {
      return false; // sin red: no borramos la sesión
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Llamada autenticada: si el access token venció, refresca una vez y reintenta. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await raw(path, init);
  if (res.status === 401 && (await refreshSession())) {
    res = await raw(path, init);
  }
  if (res.status === 401) {
    await clearSession();
    onSignedOut?.();
  }
  return parse<T>(res);
}

/** Llamadas públicas de auth: devuelven la sesión y la guardan. */
export async function authCall(path: '/auth/login' | '/auth/register' | '/auth/demo', body?: object): Promise<AuthResponse> {
  const res = await raw(path, { method: 'POST', body: JSON.stringify(body ?? {}) }, null);
  const session = await parse<AuthResponse>(res);
  await saveSession(session);
  return session;
}

export async function logoutCall() {
  const refreshToken = await tokenStore.get();
  if (refreshToken) {
    await raw('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null).catch(() => {});
  }
  await clearSession();
}
