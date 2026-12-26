import { addDays, daysBetween, periodEnd } from '@flowfinance/shared/utils';
import type { CalendarEvent } from '@/lib/calendar/aggregate';

/**
 * El resumen diario de MiCartera. Se arma con los datos del usuario y frases fijas, sin inteligencia artificial: no
 * cuesta nada ni manda datos a nadie.
 */

/** La cifra va aparte: la pantalla la marca para poder ocultarla sin tapar la frase. */
export type Part = string | { amount: string };

export interface SummaryLine {
  key: string;
  parts: Part[];
  href: string;
}

export interface SummaryInput {
  today: string;
  currency: string;
  spentYesterday: number;
  spentMonth: number;
  /** Límite y gastado del presupuesto de este mes, si hay uno. */
  budget: { limit: number; spent: number } | null;
  events: readonly CalendarEvent[];
}

const PAYMENTS: CalendarEvent['type'][] = ['card_payment', 'debt', 'subscription'];
const COLLECTIONS: CalendarEvent['type'][] = ['income', 'loan_portfolio', 'family_loan'];
const DAYS_AHEAD = 7;
const MAX_EVENTS = 3;

const money = (amount: number, currency: string) => ({
  amount: new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount),
});

function whenLabel(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  const text = new Intl.DateTimeFormat('es-SV', {
    weekday: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
  return `El ${text.replace(',', '')}`;
}

function eventLines(
  events: readonly CalendarEvent[],
  today: string,
  types: CalendarEvent['type'][],
  moreLabel: string,
): SummaryLine[] {
  const until = addDays(today, DAYS_AHEAD);
  const coming = events
    .filter((e) => types.includes(e.type) && e.date >= today && e.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date));
  const lines: SummaryLine[] = coming.slice(0, MAX_EVENTS).map((e, i) => ({
    key: `${e.type}-${i}`,
    parts: [
      `${whenLabel(e.date, today)}: ${e.type === 'subscription' ? 'se cobra ' : ''}${e.title}`,
      ...(e.amount === null ? ['.'] : [' — ', money(e.amount, e.currency), '.']),
    ],
    href: e.href,
  }));
  const rest = coming.length - MAX_EVENTS;
  if (rest > 0)
    lines.push({
      key: `mas-${moreLabel}`,
      parts: [`Y ${rest} ${moreLabel} más.`],
      href: '/app/calendario',
    });
  return lines;
}

function budgetLine({ today, currency, budget, spentMonth }: SummaryInput): SummaryLine | null {
  if (!budget || budget.limit <= 0) {
    if (spentMonth <= 0) return null;
    return {
      key: 'mes',
      parts: ['Este mes llevas ', money(spentMonth, currency), ' en gastos.'],
      href: '/app/gastos',
    };
  }
  const href = '/app/presupuesto';
  const left = Math.round((budget.limit - budget.spent) * 100) / 100;
  if (left < 0)
    return {
      key: 'mes',
      parts: ['Te pasaste del presupuesto del mes por ', money(-left, currency), '.'],
      href,
    };
  if (left === 0) return { key: 'mes', parts: ['Ya usaste todo el presupuesto del mes.'], href };

  const lastDay = periodEnd(today, 'month');
  const days = daysBetween(today, lastDay) + 1;
  return {
    key: 'mes',
    parts:
      days === 1
        ? ['Te quedan ', money(left, currency), ' del presupuesto para hoy, el último día del mes.']
        : [
            'Te quedan ',
            money(left, currency),
            ' del presupuesto: unos ',
            money(left / days, currency),
            ` por día hasta el ${Number(lastDay.slice(8))}.`,
          ],
    href,
  };
}

export function buildDailySummary(input: SummaryInput): SummaryLine[] {
  const { today, currency, spentYesterday, events } = input;
  const yesterday: SummaryLine =
    spentYesterday > 0
      ? {
          key: 'ayer',
          parts: ['Ayer gastaste ', money(spentYesterday, currency), '.'],
          href: '/app/gastos',
        }
      : {
          key: 'ayer',
          parts: ['Ayer no anotaste gastos. Si te faltó alguno, anótalo aquí.'],
          href: '/app/finn?modo=registrar',
        };

  const payments = eventLines(events, today, PAYMENTS, 'pagos');
  if (payments.length === 0) {
    payments.push({
      key: 'sin-pagos',
      parts: [`No tienes pagos programados en los próximos ${DAYS_AHEAD} días.`],
      href: '/app/calendario',
    });
  }

  const month = budgetLine(input);
  return [
    yesterday,
    ...(month ? [month] : []),
    ...payments,
    ...eventLines(events, today, COLLECTIONS, 'cobros'),
  ];
}
