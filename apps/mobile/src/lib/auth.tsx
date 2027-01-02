import type { AuthUser, LoginInput, RegisterInput } from '@padel-elo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, authCall, logoutCall, refreshSession, setSignedOutHandler } from './api';
import { unregisterPush } from './push';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  enterDemo: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const queryClient = useQueryClient();

  const signOutLocal = useCallback(() => {
    setUser(null);
    setStatus('signedOut');
    queryClient.clear();
  }, [queryClient]);

  // Al abrir la app: si hay un refresh token guardado, recuperar la sesión.
  useEffect(() => {
    setSignedOutHandler(signOutLocal);
    (async () => {
      if (await refreshSession()) {
        try {
          setUser(await api<AuthUser>('/auth/me'));
          setStatus('signedIn');
          return;
        } catch {}
      }
      setStatus('signedOut');
    })();
  }, [signOutLocal]);

  const value = useMemo<AuthContextValue>(() => {
    const signIn = async (p: Promise<{ user: AuthUser }>) => {
      const { user } = await p;
      queryClient.clear();
      setUser(user);
      setStatus('signedIn');
    };
    return {
      status,
      user,
      login: (input) => signIn(authCall('/auth/login', input)),
      register: (input) => signIn(authCall('/auth/register', input)),
      enterDemo: () => signIn(authCall('/auth/demo')),
      logout: async () => {
        await unregisterPush();
        await logoutCall();
        signOutLocal();
      },
    };
  }, [status, user, queryClient, signOutLocal]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fuera de AuthProvider');
  return ctx;
}
