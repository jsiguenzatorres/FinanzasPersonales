/**
 * Fuente única de precios y límites de los planes Gratis y Plus. Espejo de MD/FLOWFINANCE-SPEC.md §6: si cambian los
 * números, cambian aquí primero.
 */

/** Valores del enum `plan_tier` de la base. Hoy `free` es Gratis y `pro` es Plus; `starter` y `elite` no se usan. */
export type PlanTier = 'free' | 'starter' | 'pro' | 'elite';

export interface PlanLimits {
  /** Techo diario de mensajes a MiCartera. */
  finnMessagesPerDay: number;
  finnMessagesPerMonth: number;
  /** Recibos leídos con foto. */
  receiptsPerMonth: number;
  /** Itinerarios de viaje con IA. */
  itinerariesPerMonth: number;
  /** Ayudas con IA: sugerencias, notas de voz, respuestas en audio y análisis de suscripciones. */
  assistsPerMonth: number;
  attachments: {
    /** Cantidad total de archivos adjuntos que puede acumular el usuario. */
    maxCount: number;
    /** Bytes totales acumulados entre todos sus adjuntos. */
    maxTotalBytes: number;
  };
}

export interface PlanDefinition {
  displayName: 'Gratis' | 'Plus';
  /** Con IVA incluido. */
  priceMonthlyUsd: number;
  priceAnnualUsd: number;
  limits: PlanLimits;
}

export const PLANS: Record<'free' | 'plus', PlanDefinition> = {
  free: {
    displayName: 'Gratis',
    priceMonthlyUsd: 0,
    priceAnnualUsd: 0,
    limits: {
      finnMessagesPerDay: 5,
      finnMessagesPerMonth: 7,
      receiptsPerMonth: 5,
      itinerariesPerMonth: 1,
      assistsPerMonth: 10,
      attachments: { maxCount: 10, maxTotalBytes: 50 * 1024 * 1024 },
    },
  },
  plus: {
    displayName: 'Plus',
    priceMonthlyUsd: 4.99,
    priceAnnualUsd: 39.99,
    limits: {
      finnMessagesPerDay: 50,
      finnMessagesPerMonth: 300,
      receiptsPerMonth: 200,
      itinerariesPerMonth: 10,
      assistsPerMonth: 500,
      attachments: { maxCount: 1000, maxTotalBytes: 2 * 1024 * 1024 * 1024 },
    },
  },
};

const PAID_TIERS: ReadonlySet<string> = new Set<PlanTier>(['starter', 'pro', 'elite']);

/** Lo que hace falta del perfil para saber su plan: `plan` (sin vencimiento) y `plus_until` (pagado o regalado). */
export interface PlanHolder {
  plan: string | null;
  plus_until: string | null;
}

export function hasPlus(holder: PlanHolder | null | undefined, now: Date = new Date()): boolean {
  if (!holder) return false;
  if (holder.plan && PAID_TIERS.has(holder.plan)) return true;
  return !!holder.plus_until && new Date(holder.plus_until).getTime() > now.getTime();
}

export function getPlanLimits(holder: PlanHolder | null | undefined): PlanDefinition {
  return hasPlus(holder) ? PLANS.plus : PLANS.free;
}
