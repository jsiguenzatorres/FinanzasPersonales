import { Resend } from 'resend';
import { privacyUrl } from '@/lib/legal/info';

export type ReminderTrigger = 'preventive_3d' | 'preventive_2d' | 'overdue';

export interface LoanReminderEmailInput {
  to: string;
  bcc: string;
  lenderName: string;
  personName: string;
  amount: number;
  currency: string;
  dueDate: string;
  trigger: ReminderTrigger;
  sourceLabel: 'préstamo' | 'cuota';
  /** Enlace firmado para que el destinatario apague los recordatorios de este préstamo. */
  unsubscribeUrl: string;
}

function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);
}

/**
 * Los nombres (del titular y del deudor) los escribe un usuario cualquiera y se
 * insertan en un correo HTML enviado desde el dominio de la plataforma: sin
 * escapar, un nombre con etiquetas permitiría meter enlaces o texto propio en un
 * correo que parece oficial.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MAX_NAME_IN_SUBJECT = 60;

/** Texto de una sola línea, sin caracteres de control y de largo acotado, para el asunto. */
export function sanitizeForSubject(value: string): string {
  const oneLine = value
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return oneLine.length > MAX_NAME_IN_SUBJECT ? `${oneLine.slice(0, MAX_NAME_IN_SUBJECT - 1)}…` : oneLine;
}

/**
 * Préstamo familiar (sin interés, sourceLabel 'préstamo') = tono cálido y
 * breve. Cuota de préstamo con interés ('cuota') = cordial pero más
 * neutral — suele ser un préstamo más formal. Ambos lo más cortos posible.
 */
export function buildLoanReminderEmail(input: LoanReminderEmailInput): { subject: string; html: string } {
  const amountFmt = escapeHtml(formatMoney(input.amount, input.currency));
  const isFamily = input.sourceLabel === 'préstamo';

  const lenderSubject = sanitizeForSubject(input.lenderName) || 'Un contacto';
  const lender = escapeHtml(input.lenderName);
  const person = escapeHtml(input.personName);
  const dueDate = escapeHtml(input.dueDate);

  const privacy = privacyUrl();
  const footer = `
    <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0 12px" />
    <p style="font-size:12px;color:#737373;line-height:1.5">
      Este recordatorio lo programó <strong>${lender}</strong> en NovaCashtera. Si no conoces a esta persona
      o ya no quieres recibir estos mensajes,
      <a href="${escapeHtml(input.unsubscribeUrl)}">deja de recibirlos aquí</a>.${privacy ? ` <a href="${escapeHtml(privacy)}">Política de privacidad</a>.` : ''}
    </p>
  `;

  let subject: string;
  let body: string;

  if (input.trigger === 'preventive_3d' || input.trigger === 'preventive_2d') {
    const daysLeft = input.trigger === 'preventive_3d' ? 3 : 2;

    if (isFamily) {
      subject = `${lenderSubject} te manda un recordatorio con cariño`;
      body = `
        <p>Hola ${person} 💛</p>
        <p>Con cariño, un empujoncito: tienes <strong>${amountFmt}</strong> pendientes con
        <strong>${lender}</strong> — vence <strong>${dueDate}</strong> (en ${daysLeft} días).</p>
        <p>¡Gracias!</p>
      `;
    } else {
      subject = `Recordatorio: cuota con ${lenderSubject} vence en ${daysLeft} días`;
      body = `
        <p>Hola ${person},</p>
        <p>Tienes una cuota de <strong>${amountFmt}</strong> con <strong>${lender}</strong>,
        vence el <strong>${dueDate}</strong> (en ${daysLeft} días).</p>
        <p>Gracias.</p>
      `;
    }
  } else if (isFamily) {
    subject = `${lenderSubject}: tu pago sigue pendiente`;
    body = `
      <p>Hola ${person},</p>
      <p>Tu pago de <strong>${amountFmt}</strong> a <strong>${lender}</strong> venció el
      <strong>${dueDate}</strong>. Cuando puedas, ponte al día 🙏</p>
      <p>¿Ya pagaste? Ignora este mensaje.</p>
    `;
  } else {
    subject = `Cuota pendiente con ${lenderSubject}`;
    body = `
      <p>Hola ${person},</p>
      <p>Tu cuota de <strong>${amountFmt}</strong> con <strong>${lender}</strong> venció el
      <strong>${dueDate}</strong> y sigue pendiente.</p>
      <p>Te agradecemos ponerte al día. Si ya pagaste, ignora este correo.</p>
    `;
  }

  return { subject, html: `${body}${footer}` };
}

/** Envía el recordatorio vía Resend. Devuelve null si falló (y por qué). */
export async function sendLoanReminderEmail(
  input: LoanReminderEmailInput,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || apiKey === 're_placeholder' || !from) {
    return { ok: false, reason: 'RESEND_API_KEY/EMAIL_FROM no configurados' };
  }

  const { subject, html } = buildLoanReminderEmail(input);
  const resend = new Resend(apiKey);

  try {
    const { error } = await resend.emails.send({
      from,
      to: input.to,
      bcc: input.bcc,
      subject,
      html,
      // RFC 8058: los clientes de correo muestran "Cancelar suscripción" y lo hacen
      // con un POST al mismo enlace (la ruta acepta GET con confirmación y POST).
      headers: {
        'List-Unsubscribe': `<${input.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    if (error) return { ok: false, reason: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Error desconocido' };
  }
}
