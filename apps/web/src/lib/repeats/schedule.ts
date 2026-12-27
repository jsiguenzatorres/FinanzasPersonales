import { addDays } from '@flowfinance/shared/utils';

/** Cada cuánto se repite un movimiento. */
export const REPEAT_LABELS = {
  weekly: 'Cada semana',
  biweekly: 'Cada 2 semanas',
  semimonthly: 'Cada quincena (2 veces al mes)',
  monthly: 'Cada mes',
  bimonthly: 'Cada 2 meses',
  quarterly: 'Cada 3 meses',
  semiannual: 'Cada 6 meses',
  annual: 'Cada año',
} as const;
export type RepeatFreq = keyof typeof REPEAT_LABELS;
export const REPEAT_FREQS = Object.keys(REPEAT_LABELS) as RepeatFreq[];

const MONTHS = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 } as const;

export interface Schedule {
  frequency: RepeatFreq;
  /** Día del mes que se busca. En un mes más corto se usa su último día, y al siguiente se vuelve a este. */
  day: number;
}

const dayOf = (iso: string) => Number(iso.slice(8));

/** El día `day` del mes que está `add` meses después del de `iso`, sin pasarse del último. */
function inMonth(iso: string, add: number, day: number): string {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7)) - 1 + add;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10);
}

/** Los dos días de una quincena: con 15 o 30 son el 15 y el 30; con 31, el 15 y el último. */
export function fortnightDays(day: number): [number, number] {
  if (day >= 31) return [15, 31];
  return day <= 15 ? [day, day + 15] : [day - 15, day];
}

/** El día que se toma de una fecha escrita por la persona. */
export function dayFrom(iso: string, frequency: RepeatFreq): number {
  // Un pago quincenal del último día de febrero es el del 30.
  if (frequency === 'semimonthly' && iso.slice(5, 7) === '02' && iso === inMonth(iso, 0, 31)) {
    return 30;
  }
  return dayOf(iso);
}

/** La vez que sigue a la del día `iso`. */
export function nextAfter(iso: string, { frequency, day }: Schedule): string {
  if (frequency === 'weekly') return addDays(iso, 7);
  if (frequency === 'biweekly') return addDays(iso, 14);
  if (frequency === 'semimonthly') {
    const [first, second] = fortnightDays(day);
    return [inMonth(iso, 0, first), inMonth(iso, 0, second), inMonth(iso, 1, first)].find(
      (date) => date > iso,
    )!;
  }
  return inMonth(iso, MONTHS[frequency], day);
}

/** La primera vez después de `from` que no haya pasado: lo anterior a hoy no se anota solo. */
export function firstFrom(from: string, schedule: Schedule, today: string): string {
  let date = nextAfter(from, schedule);
  while (date < today) date = nextAfter(date, schedule);
  return date;
}

/** Las veces que caen hasta `until`, empezando por `next`. */
export function occurrences(
  next: string,
  schedule: Schedule,
  until: string,
  end: string | null,
  max = 60,
): string[] {
  const dates: string[] = [];
  for (let date = next; date <= until && dates.length < max; date = nextAfter(date, schedule)) {
    if (end && date > end) break;
    dates.push(date);
  }
  return dates;
}

const TIMES_A_YEAR: Record<RepeatFreq, number> = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
  bimonthly: 6,
  quarterly: 4,
  semiannual: 2,
  annual: 1,
};

/** Cuánto representa al mes, en promedio. */
export function monthlyAmount(amount: number, frequency: RepeatFreq): number {
  return (amount * TIMES_A_YEAR[frequency]) / 12;
}
