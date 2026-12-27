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

/** Lo que la persona puede apagar por separado. */
export const NOTICE_LABELS = {
  cards: 'Pagos de tarjetas y deudas: 3 días antes y el día anterior.',
  subscriptions: 'Suscripciones: el día antes del cobro.',
  collect: 'Préstamos por cobrar: ese mismo día.',
  income: 'Ingresos que esperas: ese mismo día.',
  repeats: 'Movimientos fijos con monto variable: el día que toca anotarlos.',
  budget: 'Presupuesto: una vez al acercarte al límite de una categoría y otra al gastarlo todo.',
} as const;
export type NoticeKind = keyof typeof NOTICE_LABELS;
export const NOTICE_KINDS = Object.keys(NOTICE_LABELS) as NoticeKind[];

const KIND_OF: Partial<Record<CalendarEventType, NoticeKind>> = {
  card_payment: 'cards',
  debt: 'cards',
  subscription: 'subscriptions',
  family_loan: 'collect',
  loan_portfolio: 'collect',
  income: 'income',
};

/** Lo apagado, guardado en `user_settings.notif_channels.push_muted`. */
export function mutedKinds(channels: unknown): NoticeKind[] {
  const muted =
    channels && typeof channels === 'object' && 'push_muted' in channels
      ? channels.push_muted
      : null;
  return Array.isArray(muted) ? NOTICE_KINDS.filter((kind) => muted.includes(kind)) : [];
}

const whenLabel = (days: number) =>
  days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`;

/** Una categoría del presupuesto que llegó a un nivel del que aún no se avisó. */
export interface BudgetLine {
  name: string;
  status: 'warning' | 'over';
}

/**
 * El aviso del día, o null si no hay nada que avisar: uno solo, aunque haya varias cosas. Se lee con el teléfono
 * bloqueado, así que no lleva montos ni nombres de personas.
 */
export function buildNotice(
  today: string,
  events: readonly CalendarEvent[],
  /** Movimientos fijos que tocan hoy y piden confirmar el monto. */
  repeatsToConfirm: readonly string[],
  muted: readonly NoticeKind[] = [],
  budget: readonly BudgetLine[] = [],
): Notice | null {
  const lines: { text: string; url: string }[] = [];
  const count = { income: 0, loan: 0 };

  for (const event of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const days = daysBetween(today, event.date);
    const kind = KIND_OF[event.type];
    if (!DAYS_BEFORE[event.type]?.includes(days) || (kind && muted.includes(kind))) continue;
    if (event.type === 'income') count.income++;
    else if (event.type === 'family_loan' || event.type === 'loan_portfolio') count.loan++;
    else {
      const verb = event.type === 'subscription' ? ' se cobra ' : ': ';
      lines.push({ text: `${whenLabel(days)}${verb}${event.title}`, url: event.href });
    }
  }
  for (const name of muted.includes('repeats') ? [] : repeatsToConfirm)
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

  for (const { name, status } of muted.includes('budget') ? [] : budget)
    lines.push({
      text:
        status === 'over'
          ? `Ya gastaste todo el presupuesto de ${name}`
          : `Vas cerca del límite de ${name}`,
      url: '/app/presupuesto',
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
    url: lines.every((line) => line.url === lines[0]!.url) ? lines[0]!.url : '/app/calendario',
    tag,
  };
}
