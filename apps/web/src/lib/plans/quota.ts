import { getPlanLimits, type PlanHolder } from '@flowfinance/shared/config';

/** Funciones de IA con cupo mensual por plan. Las mismas que admite la tabla `ai_usage`. */
export type QuotaFeature = 'message' | 'receipt' | 'itinerary' | 'assist';

export function quotaFor(holder: PlanHolder | null | undefined, feature: QuotaFeature): { month: number; day: number | null } {
  const { limits } = getPlanLimits(holder);
  if (feature === 'message') return { month: limits.finnMessagesPerMonth, day: limits.finnMessagesPerDay };
  if (feature === 'receipt') return { month: limits.receiptsPerMonth, day: null };
  if (feature === 'assist') return { month: limits.assistsPerMonth, day: null };
  return { month: limits.itinerariesPerMonth, day: null };
}

const NOUNS: Record<QuotaFeature, [string, string]> = {
  message: ['mensaje a MiCartera', 'mensajes a MiCartera'],
  receipt: ['lectura de recibo', 'lecturas de recibos'],
  itinerary: ['itinerario', 'itinerarios'],
  assist: ['ayuda con IA', 'ayudas con IA'],
};

/** Qué se le dice a quien ya no tiene cupo. */
export function quotaError(holder: PlanHolder | null | undefined, feature: QuotaFeature, reached: 'month' | 'day'): string {
  const { month, day } = quotaFor(holder, feature);
  const amount = (n: number) => `${n} ${NOUNS[feature][n === 1 ? 0 : 1]}`;
  if (reached === 'day') return `Llegaste al límite de hoy: ${amount(day ?? month)}. Vuelve mañana.`;
  const instead = { receipt: 'anotar el gasto a mano', assist: 'escribirlo o elegirlo a mano', message: null, itinerary: null }[feature];
  const manual = instead ? ` Mientras, puedes ${instead}.` : '';
  return `Ya usaste tu cupo de este mes: ${amount(month)}. El día 1 se renueva.${manual}`;
}
