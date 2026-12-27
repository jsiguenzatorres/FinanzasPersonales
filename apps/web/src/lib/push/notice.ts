import { daysBetween } from '@flowfinance/shared/utils';
import type { CalendarEvent, CalendarEventType } from '@/lib/calendar/aggregate';
import type { Notice } from './send';

/** Con cuántos días se avisa cada cosa. Lo que no está aquí no manda avisos. */
const DAYS_BEFORE: Partial<Record<CalendarEventType, readonly number[]>> = {
  card_payment: [3, 1],
  debt: [3, 1],
  subscription: [1],
  income: [0],
  loan_portfolio: [0],
  family_loan: [0],
};
const MAX_LINES = 4;

const whenLabel = (days: number) =>
  days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`;

/**
 * El aviso del día, o null si no hay nada que avisar: uno solo, aunque haya varias cosas. Se lee con el teléfono
 * bloqueado, así que no lleva montos ni nombres de personas.
 */
export function buildNotice(
  today: string,
  events: readonly CalendarEvent[],
  /** Movimientos fijos que tocan hoy y piden confirmar el monto. */
  repeatsToConfirm: readonly string[],
): Notice | null {
  const lines: { text: string; url: string }[] = [];
  const count = { income: 0, loan: 0 };

  for (const event of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const days = daysBetween(today, event.date);
    if (!DAYS_BEFORE[event.type]?.includes(days)) continue;
    if (event.type === 'income') count.income++;
    else if (event.type === 'family_loan' || event.type === 'loan_portfolio') count.loan++;
    else {
      const verb = event.type === 'subscription' ? ' se cobra ' : ': ';
      lines.push({ text: `${whenLabel(days)}${verb}${event.title}`, url: event.href });
    }
  }
  for (const name of repeatsToConfirm)
    lines.push({ text: `Hoy toca anotar: ${name}`, url: '/app/fijos' });
  if (count.loan > 0)
    lines.push({
      text:
        count.loan === 1
          ? 'Hoy te toca cobrar un préstamo'
          : `Hoy te toca cobrar ${count.loan} préstamos`,
      url: '/app/calendario',
    });
  if (count.income > 0)
    lines.push({
      text: count.income === 1 ? 'Hoy esperas un ingreso' : `Hoy esperas ${count.income} ingresos`,
      url: '/app/ingresos',
    });

  if (lines.length === 0) return null;
  const tag = `dia-${today}`;
  if (lines.length === 1)
    return { title: lines[0]!.text, body: 'Toca para ver los detalles.', url: lines[0]!.url, tag };

  const shown = lines.slice(0, MAX_LINES).map((line) => line.text);
  const rest = lines.length - shown.length;
  if (rest > 0) shown.push(`Y ${rest} más`);
  return {
    title: `Tienes ${lines.length} pendientes`,
    body: shown.join('\n'),
    url: '/app/calendario',
    tag,
  };
}
