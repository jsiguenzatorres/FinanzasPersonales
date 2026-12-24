import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

type Client = SupabaseClient<Database>;

/** Una compra a cuotas sin intereses tal como está en la base. */
export type InstallmentPlan = Database['public']['Tables']['cc_installment_plans']['Row'];

const COLUMNS =
  'id, user_id, card_id, transaction_id, description, total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status, created_at, updated_at';

/** Fecha de hoy en ISO (UTC), con la misma convención que el calendario y las alertas. */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Los planes activos del usuario (RLS limita a los propios), opcionalmente solo de unas tarjetas. */
export async function fetchActivePlans(
  supabase: Client,
  cardIds?: string[],
): Promise<InstallmentPlan[]> {
  if (cardIds && cardIds.length === 0) return [];
  let query = supabase.from('cc_installment_plans').select(COLUMNS).eq('status', 'active');
  if (cardIds) query = query.in('card_id', cardIds);
  const { data } = await query.order('first_billing_date', { ascending: true });
  return data ?? [];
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
