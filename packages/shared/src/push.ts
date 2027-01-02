import { z } from 'zod';

/** Token de Expo para notificaciones push de un dispositivo. */
export const PushTokenInput = z.object({
  token: z
    .string()
    .trim()
    .regex(/^Expo(nent)?PushToken\[[^\]]+\]$/, 'Token de Expo inválido'),
});
export type PushTokenInput = z.infer<typeof PushTokenInput>;

/** Lo que viaja en `data` de cada notificación: a dónde abrir la app al tocarla. */
export type PushData =
  | { kind: 'match'; groupId: string; matchId: string }
  | { kind: 'claim'; groupId: string }
  | { kind: 'group'; groupId: string }
  | { kind: 'tournament'; groupId: string; tournamentId: string };
