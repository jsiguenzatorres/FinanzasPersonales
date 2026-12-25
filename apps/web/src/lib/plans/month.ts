import { todayIn } from '@flowfinance/shared/utils';

/** Momento en que empezó el mes en la zona de la app (El Salvador, siempre UTC−6). */
export function startOfMonth(now: Date = new Date()): Date {
  return new Date(`${todayIn(null, now).slice(0, 7)}-01T00:00:00-06:00`);
}
