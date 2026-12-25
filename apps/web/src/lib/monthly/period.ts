import { addDays, periodStart, shiftPeriod, type DateRange } from '@flowfinance/shared/utils';

/** Días del mes en que se intenta enviar. Más de uno: si un día falla o no alcanza el tiempo, sale al siguiente. */
export const SEND_DAYS = 5;

export interface MonthlyPeriod extends DateRange {
  /** AAAA-MM: con esto se recuerda qué ya se envió. */
  period: string;
}

/** El mes que terminó, si hoy (en la zona del usuario) toca enviarlo; si no, null. */
export function monthToSend(today: string): MonthlyPeriod | null {
  if (Number(today.slice(8, 10)) > SEND_DAYS) return null;
  const start = periodStart(today, 'month');
  const from = shiftPeriod(start, 'month', -1);
  return { period: from.slice(0, 7), from, to: addDays(start, -1) };
}
