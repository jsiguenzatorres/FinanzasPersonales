import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Resend } from 'resend';
import { privacyUrl } from '@/lib/legal/info';
import { escapeHtml, sanitizeForSubject } from '@/lib/reminders/email';
import { reportFileName } from '@/lib/reports/format';
import { buildPdf } from '@/lib/reports/pdf';
import type { Report } from '@/lib/reports/types';

export interface MonthlyMail {
  to: string;
  bcc?: string;
  subject: string;
  html: string;
  unsubscribeUrl: string;
  attachment: { filename: string; content: Buffer };
  /** El mismo correo no sale dos veces aunque se pierda la respuesta del proveedor. */
  idempotencyKey: string;
}

export type SendResult = { ok: true } | { ok: false; reason: string };
export type SendMail = (mail: MonthlyMail) => Promise<SendResult>;

export const sendMonthlyMail: SendMail = async (mail) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || apiKey === 're_placeholder' || !from) {
    return { ok: false, reason: 'RESEND_API_KEY/EMAIL_FROM no configurados' };
  }
  try {
    const { error } = await new Resend(apiKey).emails.send(
      {
        from,
        to: mail.to,
        ...(mail.bcc ? { bcc: mail.bcc } : {}),
        subject: mail.subject,
        html: mail.html,
        attachments: [mail.attachment],
        headers: {
          'List-Unsubscribe': `<${mail.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      },
      { idempotencyKey: mail.idempotencyKey },
    );
    return error ? { ok: false, reason: error.message } : { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Error desconocido' };
  }
};

let logo: Promise<string | undefined> | undefined;

/** El símbolo de la app para el PDF; si no se puede leer, el PDF sale igual con el nombre. */
function loadLogo(): Promise<string | undefined> {
  logo ??= readFile(path.join(process.cwd(), 'public/icons/icon-192.png')).then(
    (file) => `data:image/png;base64,${file.toString('base64')}`,
    () => undefined,
  );
  return logo;
}

export async function pdfAttachment(report: Report, now: Date): Promise<MonthlyMail['attachment']> {
  return {
    filename: reportFileName(report, 'pdf', now),
    content: Buffer.from(buildPdf(report, now, await loadLogo())),
  };
}

export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);

const cell = (value: string, right = false, bold = false) =>
  `<td style="padding:8px 0;border-bottom:1px solid #eee;${right ? 'text-align:right;' : ''}${bold ? 'font-weight:bold;' : ''}">${escapeHtml(value)}</td>`;

/** Todo el texto que llega aquí se escapa: los nombres los escribe cualquier usuario. `footer` ya debe venir escapado. */
export function mailLayout(input: {
  greeting: string;
  intro: string;
  rows: { label: string; value: string; strong?: boolean }[];
  note?: string;
  closing: string;
  footer: string;
}): string {
  const privacy = privacyUrl();
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#2b211c;font-size:15px;line-height:1.5;max-width:560px">
      <p>${escapeHtml(input.greeting)}</p>
      <p>${escapeHtml(input.intro)}</p>
      <table role="presentation" style="width:100%;border-collapse:collapse;margin:16px 0">
        ${input.rows.map((row) => `<tr>${cell(row.label, false, row.strong)}${cell(row.value, true, row.strong)}</tr>`).join('')}
      </table>
      ${input.note ? `<p><strong>${escapeHtml(input.note)}</strong></p>` : ''}
      <p>${escapeHtml(input.closing)}</p>
      <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0 12px" />
      <p style="font-size:12px;color:#737373;line-height:1.5">${input.footer}${privacy ? ` <a href="${escapeHtml(privacy)}">Política de privacidad</a>.` : ''}</p>
    </div>
  `;
}

export { escapeHtml, sanitizeForSubject };
