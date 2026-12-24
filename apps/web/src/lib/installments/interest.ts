import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { billingDate, installmentSchedule, planProgress } from '@flowfinance/shared/utils';
import type { InstallmentPlan } from './queries';

type Client = SupabaseClient<Database>;

/** Un interés por registrar: lo que entiende `post_installment_interest` (migración 20261224150000). */
export type InterestItem = {
  number: number;
  billing_date: string;
  amount: number;
}

/** El plan lleva intereses (tasa mayor a 0). */
export function planHasInterest(plan: Pick<InstallmentPlan, 'interest_rate_annual'>): boolean {
  return plan.interest_rate_annual > 0;
}

/**
 * Los intereses que ya se debieron registrar a una fecha y todavía no están: los de las cuotas ya facturadas (su
 * corte ya pasó o es hoy) cuyo número no está en `posted`. Los montos salen de la misma tabla de cuotas que ve el
 * usuario (`installmentSchedule` con la cuota guardada), así que lo registrado y lo mostrado nunca difieren.
 */
export function interestToPost(
  plan: InstallmentPlan,
  posted: ReadonlySet<number>,
  today: string,
): InterestItem[] {
  if (plan.status !== 'active' || !planHasInterest(plan)) return [];
  const billed = planProgress(plan, today).billed;
  if (billed === 0) return [];
  const { rows } = installmentSchedule(
    plan.total_amount,
    plan.interest_rate_annual,
    plan.installments_count,
    plan.installment_amount,
  );
  return rows
    .slice(0, billed)
    .filter((row) => !posted.has(row.number) && row.interest > 0)
    .map((row) => ({
      number: row.number,
      billing_date: billingDate(plan.first_billing_date, row.number - 1),
      amount: row.interest,
    }));
}

/**
 * Registra en la tarjeta el interés de las cuotas ya facturadas de estos planes (movimientos `interest_paid`, que
 * suben la deuda de la tarjeta como lo hace el banco al facturar). Devuelve los ids de los planes que NO se pudieron
 * poner al día (el resto quedó al día). Es seguro llamarla en cada lectura:
 *   - solo toca planes activos con intereses y con alguna cuota facturada;
 *   - primero lee qué cuotas ya están registradas y solo manda las que faltan (si no falta ninguna, no escribe);
 *   - la base lo hace todo o nada por plan y no repite una cuota aunque dos pantallas lean a la vez.
 * Si algo falla, el saldo queda un corte atrás hasta la próxima lectura: no se pierde ni se duplica nada.
 */
export async function postInterestForPlans(
  supabase: Client,
  plans: InstallmentPlan[],
  today: string,
): Promise<Set<string>> {
  const failed = new Set<string>();
  const candidates = plans.filter(
    (p) => p.status === 'active' && planHasInterest(p) && planProgress(p, today).billed > 0,
  );
  if (candidates.length === 0) return failed;

  const { data: postings, error } = await supabase
    .from('cc_installment_interest_postings')
    .select('plan_id, installment_number')
    .in(
      'plan_id',
      candidates.map((p) => p.id),
    );
  if (error) {
    for (const p of candidates) failed.add(p.id);
    return failed;
  }

  const postedByPlan = new Map<string, Set<number>>();
  for (const row of postings ?? []) {
    const set = postedByPlan.get(row.plan_id) ?? new Set<number>();
    set.add(row.installment_number);
    postedByPlan.set(row.plan_id, set);
  }

  await Promise.all(
    candidates.map(async (plan) => {
      const items = interestToPost(plan, postedByPlan.get(plan.id) ?? new Set(), today);
      if (items.length === 0) return;
      const { error: rpcError } = await supabase.rpc('post_installment_interest', {
        p_plan_id: plan.id,
        p_items: items,
      });
      if (rpcError) failed.add(plan.id);
    }),
  );
  return failed;
}

/**
 * Pone al día el interés de TODOS los planes activos con intereses del usuario (RLS limita a los propios). Se llama
 * antes de leer el saldo de las tarjetas, para que lo que se muestra ya incluya el interés que el banco facturó en
 * el último corte. Nunca lanza: si algo falla, esa lectura muestra el saldo un corte atrás.
 */
export async function postDueInterest(supabase: Client, today: string): Promise<void> {
  try {
    const { data: plans } = await supabase
      .from('cc_installment_plans')
      .select(
        'id, user_id, card_id, transaction_id, description, total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status, created_at, updated_at',
      )
      .eq('status', 'active')
      .gt('interest_rate_annual', 0);
    if (!plans || plans.length === 0) return;
    await postInterestForPlans(supabase, plans, today);
  } catch {
    // Mejor mostrar el saldo un corte atrás que romper la pantalla.
  }
}
