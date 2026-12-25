import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Enlace de baja de los recordatorios de cobro.
 *
 * El deudor no tiene cuenta, así que la baja se autoriza con una firma HMAC en el
 * propio enlace: solo quien recibió el correo (o el titular, que va en copia
 * oculta) puede apagar los recordatorios de ESE préstamo, y la firma no sirve para
 * ningún otro.
 *
 * La llave se deriva de CRON_SECRET (ya existe en el servidor) con una etiqueta
 * propia, para no tener que configurar otro secreto y para que la firma no sirva
 * como CRON_SECRET ni al revés. Rotar CRON_SECRET invalida los enlaces ya enviados.
 */

/** `statement`: el estado de cuenta mensual de un deudor (id del destinatario). `monthly_report`: el del propio usuario. */
export type UnsubscribeKind = 'family_loan' | 'loan_portfolio' | 'statement' | 'monthly_report';

export const UNSUBSCRIBE_KINDS: readonly UnsubscribeKind[] = [
  'family_loan',
  'loan_portfolio',
  'statement',
  'monthly_report',
];

const KEY_LABEL = 'flowfinance:reminders-unsubscribe:v1';

function signingKey(): Buffer | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null;
  return createHmac('sha256', secret).update(KEY_LABEL).digest();
}

function sign(kind: UnsubscribeKind, id: string): string | null {
  const key = signingKey();
  if (!key) return null;
  return createHmac('sha256', key).update(`${kind}:${id}`).digest('base64url');
}

export function isUnsubscribeKind(value: unknown): value is UnsubscribeKind {
  return typeof value === 'string' && (UNSUBSCRIBE_KINDS as readonly string[]).includes(value);
}

/** Comprueba la firma en tiempo constante. Sin CRON_SECRET configurado, nunca valida. */
export function verifyUnsubscribeSignature(kind: UnsubscribeKind, id: string, signature: string): boolean {
  const expected = sign(kind, id);
  if (!expected) return false;
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * URL absoluta de baja para un préstamo, o null si no se puede firmar (falta
 * CRON_SECRET) o no hay URL pública de la app. El que llama NO debe enviar el
 * correo sin enlace de baja.
 */
export function buildUnsubscribeUrl(kind: UnsubscribeKind, id: string): string | null {
  const signature = sign(kind, id);
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (!signature || !base) return null;

  const url = new URL('/api/recordatorios/baja', base);
  url.searchParams.set('k', kind);
  url.searchParams.set('id', id);
  url.searchParams.set('s', signature);
  return url.toString();
}
