import { getPlanLimits } from '@flowfinance/shared/config';
import { todayIn } from '@flowfinance/shared/utils';

/** Momento en que empezó el mes en la zona de la app (El Salvador, siempre UTC−6). */
export function startOfMonth(now: Date = new Date()): Date {
  return new Date(`${todayIn(null, now).slice(0, 7)}-01T00:00:00-06:00`);
}

/**
 * `null` si el usuario puede mandar otro mensaje a MiCartera, o por qué no. Los topes salen de `plans.ts`: uno al día y,
 * en los planes Free y Starter, otro al mes.
 */
export function messageLimitError(
  plan: string | null | undefined,
  sent: { today: number; month: number },
): string | null {
  const { finnMessagesPerDay: perDay, finnMessagesPerMonth: perMonth } = getPlanLimits(plan).limits;
  if (perMonth !== null && sent.month >= perMonth) {
    return `Ya usaste los ${perMonth} mensajes de este mes con MiCartera. El día 1 vuelves a tener ${perMonth}.`;
  }
  if (sent.today >= perDay) return `Alcanzaste tu límite diario de MiCartera (${perDay} mensajes). Vuelve mañana.`;
  return null;
}
