import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Guarda el refresh token. En el celular va al llavero del sistema (SecureStore);
 * en la web, que no lo tiene, a localStorage (solo para desarrollo).
 */
const KEY = 'padel-elo.refreshToken';

export const tokenStore = {
  async get(): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(token: string): Promise<void> {
    if (Platform.OS === 'web') return void globalThis.localStorage?.setItem(KEY, token);
    await SecureStore.setItemAsync(KEY, token);
  },
  async clear(): Promise<void> {
    if (Platform.OS === 'web') return void globalThis.localStorage?.removeItem(KEY);
    await SecureStore.deleteItemAsync(KEY);
  },
};
