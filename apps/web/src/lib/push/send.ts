import webpush from 'web-push';
import type { PushSubscriptionData } from './subscription';

export interface Notice {
  title: string;
  body: string;
  /** Página de la app que abre al tocarlo. */
  url: string;
  /** Un aviso con la misma etiqueta reemplaza al anterior en vez de sumarse. */
  tag: string;
}

export interface PushConfig {
  publicKey: string;
  privateKey: string;
}

/** Las llaves del servidor. Sin ellas los avisos no existen en ninguna pantalla. */
export function pushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)) {
    console.error('[avisos] VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY no tienen el formato esperado.');
    return null;
  }
  return { publicKey, privateKey };
}

/** `gone`: el teléfono ya no recibe avisos (los apagó o desinstaló la app) y hay que olvidarlo. */
export type PushResult = 'sent' | 'gone' | 'failed';
export type SendPush = (
  config: PushConfig,
  subscription: PushSubscriptionData,
  notice: Notice,
) => Promise<PushResult>;

const TIMEOUT_MS = 8_000;
/** Si el teléfono está apagado, el aviso espera hasta 12 horas; después ya no sirve. */
const TTL_SECONDS = 12 * 3600;

export const sendPush: SendPush = async (config, subscription, notice) => {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';
  try {
    await webpush.sendNotification(subscription, JSON.stringify(notice), {
      vapidDetails: {
        subject: appUrl.startsWith('https://') ? appUrl : 'mailto:avisos@ejemplo.com',
        ...config,
      },
      TTL: TTL_SECONDS,
      timeout: TIMEOUT_MS,
    });
    return 'sent';
  } catch (error) {
    const status = error instanceof webpush.WebPushError ? error.statusCode : null;
    if (status === 404 || status === 410) return 'gone';
    // Sin la dirección del teléfono: quien la tenga podría mandarle avisos vacíos.
    console.error('[avisos] no se pudo enviar:', status ?? 'sin respuesta');
    return 'failed';
  }
};

const FIRST_WAITS_MS = [0, 1_000, 2_000, 3_000, 4_000];

/**
 * El primer aviso de un dispositivo. Google a veces responde 410 («ya no existe») los primeros segundos de una alta
 * nueva y después la reconoce (medido el 2026-12-26: hasta 9 s), así que aquí se insiste antes de darla por perdida.
 */
export async function sendFirst(
  config: PushConfig,
  subscription: PushSubscriptionData,
  notice: Notice,
  send: SendPush = sendPush,
  waits: readonly number[] = FIRST_WAITS_MS,
): Promise<boolean> {
  for (const wait of waits) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if ((await send(config, subscription, notice)) === 'sent') return true;
  }
  return false;
}
