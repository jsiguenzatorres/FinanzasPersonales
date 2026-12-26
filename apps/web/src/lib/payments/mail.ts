/** Correos de cobro: comprobante, vencimiento, transferencia no encontrada y avisos a quien administra. */
import { Resend } from 'resend';
import { legalInfo } from '@/lib/legal/info';
import { escapeHtml, mailLayout, money } from '@/lib/monthly/mail';
import { PROVIDER_NAMES, REFUND_DAYS } from './config';

export interface PaymentMail {
  to: string;
  subject: string;
  html: string;
  /** El mismo correo no sale dos veces aunque se repita el aviso. */
  idempotencyKey?: string;
}

export type SendPaymentMail = (mail: PaymentMail) => Promise<boolean>;

export const sendPaymentMail: SendPaymentMail = async ({ idempotencyKey, ...mail }) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || apiKey === 're_placeholder' || !from) return false;
  try {
    const { error } = await new Resend(apiKey).emails.send(
      { from, ...mail },
      idempotencyKey ? { idempotencyKey } : undefined,
    );
    if (error) console.error('[pagos] No se envió un correo:', error.name);
    return !error;
  } catch (error) {
    console.error('[pagos] No se envió un correo:', error instanceof Error ? error.name : 'desconocido');
    return false;
  }
};

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-SV', { dateStyle: 'long', timeZone: 'America/El_Salvador' });

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

/** Quién vende, con su NIT si ya está en el servidor. */
function seller(): string {
  const info = legalInfo();
  if (!info) return 'NovaCashtera.';
  return `NovaCashtera, de ${escapeHtml(info.name)}${info.nit ? ` (NIT ${escapeHtml(info.nit)})` : ''}. ${escapeHtml(info.email)} · ${escapeHtml(info.phone)}.`;
}

export function receiptMail(input: {
  name: string;
  provider: string;
  reference: string;
  months: number;
  amount: number;
  until: string;
  paidAt: string;
}): Pick<PaymentMail, 'subject' | 'html'> {
  return {
    subject: 'Comprobante de tu pago de Plus',
    html: mailLayout({
      greeting: `Hola ${input.name},`,
      intro: 'Recibimos tu pago. Este es tu comprobante.',
      rows: [
        { label: 'Plan', value: `Plus, ${input.months === 12 ? '1 año' : input.months === 1 ? '1 mes' : `${input.months} meses`}` },
        { label: 'Total pagado', value: money(input.amount, 'USD'), strong: true },
        { label: 'Medio', value: PROVIDER_NAMES[input.provider] ?? input.provider },
        { label: 'Referencia', value: input.reference },
        { label: 'Fecha', value: longDate(input.paidAt) },
        { label: 'Tienes Plus hasta', value: longDate(input.until), strong: true },
      ],
      note: 'No se renueva solo: no habrá ningún cobro automático.',
      closing: `Puedes pedir la devolución dentro de los ${REFUND_DAYS} días siguientes, en Tu plan. Este comprobante no es una factura.`,
      footer: seller(),
    }),
  };
}

export function expiryMail(input: { name: string; until: string }): Pick<PaymentMail, 'subject' | 'html'> {
  return {
    subject: `Tu Plus termina el ${longDate(input.until)}`,
    html: mailLayout({
      greeting: `Hola ${input.name},`,
      intro: 'Te avisamos con tiempo: tu periodo de Plus está por terminar.',
      rows: [{ label: 'Termina', value: longDate(input.until), strong: true }],
      note: 'No se renueva solo ni se te cobrará nada.',
      closing: `Si quieres seguir con Plus, entra a ${appUrl()}/app/plan. Si no, pasas a Gratis y lo que registraste se conserva.`,
      footer: seller(),
    }),
  };
}

export function rejectedMail(input: { name: string; amount: number; reason: string }): Pick<PaymentMail, 'subject' | 'html'> {
  return {
    subject: 'No pudimos confirmar tu transferencia',
    html: mailLayout({
      greeting: `Hola ${input.name},`,
      intro: 'Revisamos el comprobante que nos indicaste y no pudimos confirmar el pago.',
      rows: [{ label: 'Monto', value: money(input.amount, 'USD') }],
      note: input.reason,
      closing: `Puedes enviarlo de nuevo en ${appUrl()}/app/plan o responder a la persona que aparece abajo.`,
      footer: seller(),
    }),
  };
}

/** Aviso a `PAYMENTS_ALERT_TO` (o `ERROR_ALERT_TO`), sin datos de quien paga. */
export async function alertPayments(subject: string, text: string, send: SendPaymentMail = sendPaymentMail): Promise<void> {
  const to = process.env.PAYMENTS_ALERT_TO?.trim() || process.env.ERROR_ALERT_TO?.trim();
  if (!to) return;
  await send({
    to,
    subject: `[Cobros] ${subject}`,
    html: `<p>${escapeHtml(text)}</p><p><a href="${escapeHtml(appUrl())}/app/admin/pagos">Abrir Cobros</a></p>`,
  });
}
