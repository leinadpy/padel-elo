import { useSyncExternalStore } from 'react';

/**
 * Invitación abierta por link, guardada hasta que la persona tenga sesión.
 * La escribe src/app/+native-intent.tsx, que ve cada link antes de que el router navegue.
 */
let token: string | null = null;
const listeners = new Set<() => void>();

export function setPendingInvite(value: string | null) {
  token = value;
  listeners.forEach((l) => l());
}

export function usePendingInvite(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => token,
  );
}
