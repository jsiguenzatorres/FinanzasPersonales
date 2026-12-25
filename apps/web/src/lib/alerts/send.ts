import { createAlertGate, describeError, type ErrorPlace } from './error-report';

const gate = createAlertGate();

/** Envía el error a `ERROR_ALERT_TO`. Sin esa variable no hace nada: el error ya quedó en el registro del servidor. */
export async function alertError(error: unknown, place: ErrorPlace): Promise<void> {
  const to = process.env.ERROR_ALERT_TO;
  const from = process.env.EMAIL_FROM;
  const apiKey = process.env.RESEND_API_KEY;
  if (!to || !from || !apiKey || apiKey === 're_placeholder') return;

  const report = describeError(error, place);
  if (!report || !gate(report.key)) return;
  try {
    const response = await fetch(`${process.env.RESEND_BASE_URL || 'https://api.resend.com'}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: report.subject, text: report.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error('[alertas] No se envió el aviso de error: HTTP', response.status);
  } catch (failure) {
    console.error('[alertas] No se envió el aviso de error:', failure instanceof Error ? failure.name : 'desconocido');
  }
}
