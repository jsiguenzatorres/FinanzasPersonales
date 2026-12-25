import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { planStatusAt, todayIn } from '@flowfinance/shared/utils';
import { postInterestForPlans } from './interest';

type Client = SupabaseClient<Database>;

/** Una compra a cuotas (con o sin intereses) tal como está en la base. */
export type InstallmentPlan = Database['public']['Tables']['cc_installment_plans']['Row'];

const COLUMNS =
  'id, user_id, card_id, transaction_id, description, total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status, created_at, updated_at';

/** Fecha de hoy en ISO donde vive el usuario, con la misma convención que el calendario y las alertas. */
export function todayIso(now: Date = new Date()): string {
  return todayIn(null, now);
}

/**
 * Pasa a «completed» los planes activos que ya facturaron todas sus cuotas y devuelve solo los que siguen activos.
 *
 * El avance de un plan se deduce de las fechas (no se guarda por cuota), así que nada cambia al pasar el último corte:
 * esto solo deja la base al día para que la lista de planes activos no crezca con compras ya pagadas. Es a propósito
 * «lo mejor que se pueda»: si la escritura falla, el plan se ignora igual (ya no reserva nada) y se vuelve a intentar
 * en la próxima lectura. Quien llama no pierde nada: un plan terminado no aparta cupo ni suma al saldo exigible.
 *
 * Un plan con intereses solo se completa cuando el interés de todas sus cuotas ya está registrado en la tarjeta: se
 * registra aquí mismo antes de marcarlo, y si no se pudo, el plan sigue activo y se vuelve a intentar en la próxima
 * lectura (así nunca queda un plan terminado con intereses sin cargar).
 */
export async function settleFinishedPlans(
  supabase: Client,
  plans: InstallmentPlan[],
  today: string,
): Promise<InstallmentPlan[]> {
  const due = plans.filter((p) => p.status === 'active' && planStatusAt(p, today) === 'completed');
  if (due.length === 0) return plans;

  const notPosted = await postInterestForPlans(supabase, due, today);
  const finished = due.filter((p) => !notPosted.has(p.id));
  if (finished.length === 0) return plans;

  await supabase
    .from('cc_installment_plans')
    .update({ status: 'completed' })
    .in(
      'id',
      finished.map((p) => p.id),
    )
    .eq('status', 'active');

  const done = new Set(finished.map((p) => p.id));
  return plans.filter((p) => !done.has(p.id));
}

/**
 * Los planes activos del usuario (RLS limita a los propios), opcionalmente solo de unas tarjetas. Los que ya
 * facturaron todas sus cuotas se pasan a «completed» al leerlos y no se devuelven (ver `settleFinishedPlans`).
 */
export async function fetchActivePlans(
  supabase: Client,
  cardIds?: string[],
  today: string = todayIso(),
): Promise<InstallmentPlan[]> {
  if (cardIds && cardIds.length === 0) return [];
  let query = supabase.from('cc_installment_plans').select(COLUMNS).eq('status', 'active');
  if (cardIds) query = query.in('card_id', cardIds);
  const { data } = await query.order('first_billing_date', { ascending: true });
  return settleFinishedPlans(supabase, data ?? [], today);
}

/** Un plan por su id (cualquier estado; RLS limita a los propios), o null si no existe. */
export async function fetchPlanById(
  supabase: Client,
  planId: string,
): Promise<InstallmentPlan | null> {
  const { data } = await supabase
    .from('cc_installment_plans')
    .select(COLUMNS)
    .eq('id', planId)
    .maybeSingle();
  return data ?? null;
}

/** El plan de una compra (cualquier estado), o null si no se pagó en cuotas. */
export async function fetchPlanForTransaction(
  supabase: Client,
  transactionId: string,
): Promise<InstallmentPlan | null> {
  const { data } = await supabase
    .from('cc_installment_plans')
    .select(COLUMNS)
    .eq('transaction_id', transactionId)
    .maybeSingle();
  return data ?? null;
}

/** Agrupa planes por tarjeta. */
export function groupPlansByCard(plans: InstallmentPlan[]): Map<string, InstallmentPlan[]> {
  const byCard = new Map<string, InstallmentPlan[]>();
  for (const plan of plans) {
    const list = byCard.get(plan.card_id);
    if (list) list.push(plan);
    else byCard.set(plan.card_id, [plan]);
  }
  return byCard;
}

/** Suma `days` días a una fecha ISO. */
export function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
