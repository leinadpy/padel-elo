import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { TamaguiProvider } from 'tamagui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { setPendingInvite, usePendingInvite } from '@/lib/pending-invite';
import { usePush } from '@/lib/push';
import { tamaguiConfig } from '@/tamagui.config';

SplashScreen.preventAutoHideAsync();

// Al volver la app al frente, React Query refresca lo que esté viejo (pedidos nuevos, partidos de otros).
focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => sub.remove();
});

/**
 * Un link de invitación abierto sin sesión cae en el login (Stack.Protected) y se perdería.
 * Apenas la persona entra o crea su cuenta, la llevamos a la invitación.
 */
function useResumeInvite(status: 'loading' | 'signedOut' | 'signedIn') {
  const token = usePendingInvite();
  const pathname = usePathname();
  useEffect(() => {
    if (status !== 'signedIn' || !token) return;
    setPendingInvite(null);
    // Con sesión, el router ya abrió el link solo.
    if (pathname === `/invite/${token}`) return;
    setTimeout(() => router.push({ pathname: '/invite/[token]', params: { token } }), 0);
  }, [status, token, pathname]);
}

function RootStack() {
  const { status, user } = useAuth();
  useResumeInvite(status);
  // El demo es una cuenta compartida: no recibe avisos.
  usePush(status === 'signedIn' && !!user && !user.email.endsWith('@demo.invalid'));

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;
  const signedIn = status === 'signedIn';

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ title: 'Crear cuenta' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );

  return (
    <TamaguiProvider config={tamaguiConfig} defaultTheme={scheme === 'dark' ? 'dark' : 'light'}>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <StatusBar style="auto" />
            <RootStack />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </TamaguiProvider>
  );
}
