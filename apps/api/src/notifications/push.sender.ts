import { Injectable, Logger } from '@nestjs/common';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: object;
}

/** Resultado por mensaje, en el mismo orden: `invalid` = el token ya no existe y hay que borrarlo. */
export type PushResult = 'ok' | 'invalid' | 'error';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100; // máximo que acepta Expo por pedido

/** Manda notificaciones por el servicio de Expo. En los tests se reemplaza `send`. */
@Injectable()
export class PushSender {
  private readonly log = new Logger(PushSender.name);

  async send(messages: PushMessage[]): Promise<PushResult[]> {
    const results: PushResult[] = [];
    for (let i = 0; i < messages.length; i += CHUNK) {
      const chunk = messages.slice(i, i + CHUNK);
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
          },
          body: JSON.stringify(chunk.map((m) => ({ ...m, sound: 'default' }))),
        });
        if (!res.ok) throw new Error(`Expo respondió ${res.status}`);
        const { data } = (await res.json()) as { data: { status: string; details?: { error?: string } }[] };
        for (const t of data) {
          results.push(t.status === 'ok' ? 'ok' : t.details?.error === 'DeviceNotRegistered' ? 'invalid' : 'error');
        }
      } catch (e) {
        this.log.warn(`No se pudieron mandar ${chunk.length} notificaciones: ${(e as Error).message}`);
        results.push(...chunk.map(() => 'error' as const));
      }
    }
    return results;
  }
}
