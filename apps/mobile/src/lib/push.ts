import type { PushData } from '@padel-elo/shared';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from './api';

type Notifications = typeof import('expo-notifications');

const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/**
 * Los avisos push necesitan un proyecto de EAS (el token de Expo se pide con su projectId),
 * y Expo Go en Android ya no los soporta: ahí hace falta una build propia.
 */
export const pushSupported =
  !!projectId && !(Constants.executionEnvironment === ExecutionEnvironment.StoreClient && Platform.OS === 'android');

// Import diferido: en Expo Go para Android el módulo se queja apenas se carga.
let mod: Promise<Notifications> | null = null;
function notifications(): Promise<Notifications> | null {
  if (!pushSupported) return null;
  mod ??= import('expo-notifications').then((N) => {
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    return N;
  });
  return mod;
}

let registered: string | null = null;

/** Pide permiso (una vez) y le pasa el token del teléfono a la API. Falla en silencio. */
export async function registerPush(): Promise<void> {
  const N = await notifications();
  if (!N) return;
  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', { name: 'Avisos del grupo', importance: N.AndroidImportance.DEFAULT });
    }
    let { status } = await N.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await N.requestPermissionsAsync());
    if (status !== 'granted') return;
    const { data: token } = await N.getExpoPushTokenAsync({ projectId });
    await api('/me/push-token', { method: 'PUT', body: JSON.stringify({ token }) });
    registered = token;
  } catch (e) {
    console.warn('No se pudo activar las notificaciones', e);
  }
}

/** Antes de cerrar sesión: que este teléfono deje de recibir avisos de la cuenta. */
export async function unregisterPush(): Promise<void> {
  if (!registered) return;
  const token = registered;
  registered = null;
  await api('/me/push-token', { method: 'DELETE', body: JSON.stringify({ token }) }).catch(() => {});
}

function open(data: Partial<PushData> | undefined) {
  if (!data?.groupId) return;
  if (data.kind === 'tournament' && data.tournamentId) {
    router.push({ pathname: '/group/[groupId]/tournament/[tournamentId]', params: { groupId: data.groupId, tournamentId: data.tournamentId } });
  } else {
    router.push({ pathname: '/group/[groupId]', params: { groupId: data.groupId } });
  }
}

/** Con sesión: registra el teléfono y, al tocar un aviso, abre el grupo o el torneo. */
export function usePush(enabled: boolean) {
  useEffect(() => {
    const N = enabled ? notifications() : null;
    if (!N) return;
    let sub: { remove(): void } | null = null;
    let cancelled = false;
    void registerPush();
    void N.then(async (n) => {
      if (cancelled) return;
      sub = n.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data as Partial<PushData>));
      // La app estaba cerrada y se abrió tocando un aviso.
      const last = await n.getLastNotificationResponseAsync();
      if (last && !cancelled) {
        open(last.notification.request.content.data as Partial<PushData>);
        await n.clearLastNotificationResponseAsync();
      }
    });
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [enabled]);
}
