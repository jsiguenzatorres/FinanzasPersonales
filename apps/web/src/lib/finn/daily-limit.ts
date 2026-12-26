import { todayIn } from '@flowfinance/shared/utils';

/**
 * Cuántas veces al día puede cada usuario usar cada función de IA. Es un techo contra el abuso y el gasto, holgado
 * para el uso normal. Los mensajes a MiCartera, los recibos y los itinerarios tienen además el cupo mensual de su plan (`lib/plans`).
 */
const DAILY_LIMITS = {
  category: { max: 60, label: 'sugerencias de categoría' },
  incomeType: { max: 40, label: 'sugerencias de tipo de ingreso' },
  receipt: { max: 60, label: 'lecturas de recibos' },
  voiceNote: { max: 40, label: 'notas de voz' },
  // Una frase que no se entiende devuelve el cupo del mes: este tope evita repetirlas sin fin.
  record: { max: 60, label: 'registros dictados' },
  listen: { max: 40, label: 'respuestas en audio' },
  subscriptions: { max: 5, label: 'análisis de suscripciones' },
  itinerary: { max: 10, label: 'itinerarios' },
} as const;

export type AiFeature = keyof typeof DAILY_LIMITS;

interface Usage {
  day: string;
  counts: Map<string, number>;
}

/**
 * En memoria: la app corre en un solo proceso, así que el conteo es exacto hasta que se reinicia. Va en `globalThis`
 * porque Next puede cargar este archivo una vez por ruta y cada copia contaría aparte.
 */
const store = globalThis as typeof globalThis & { __novaAiUsage?: Usage };

/**
 * Anota un uso y dice si cabe en el límite de hoy: `null` si cabe, o el mensaje para el usuario. Llamar justo antes de
 * pedirle algo al modelo, con la sesión ya comprobada. `max` baja el techo, por ejemplo al del plan.
 */
export function takeAiUse(
  userId: string,
  feature: AiFeature,
  { max = Infinity, now = new Date() }: { max?: number; now?: Date } = {},
): string | null {
  const day = todayIn(null, now);
  if (store.__novaAiUsage?.day !== day) store.__novaAiUsage = { day, counts: new Map() };
  const { counts } = store.__novaAiUsage;
  const limit = DAILY_LIMITS[feature];
  const cap = Math.min(limit.max, max);
  const key = `${feature}:${userId}`;
  const used = counts.get(key) ?? 0;
  if (used >= cap) return `Llegaste al límite de hoy: ${cap} ${limit.label}. Vuelve mañana.`;
  counts.set(key, used + 1);
  return null;
}
