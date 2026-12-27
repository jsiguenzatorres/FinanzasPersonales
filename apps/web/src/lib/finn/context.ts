import { computePersonalExpenseTotal } from '@/lib/expenses/personal-spend';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { dueNow, pendingToBill, periodStart, todayIn } from '@flowfinance/shared/utils';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { fetchActivePlans, groupPlansByCard } from '@/lib/installments/queries';
import { postDueInterest } from '@/lib/installments/interest';
import { postDueRepeats } from '@/lib/repeats/post';
import { rolloverTotal } from '@/lib/budgets/rollover';

export interface FinnContextSnapshot {
  liquidity: { total_balance: number };
  budget: {
    has_active_budget: boolean;
    execution_pct?: number;
    categories_over?: number;
    categories_warning?: number;
  };
  net_worth: { total_assets: number; total_liabilities: number; net_worth: number };
  income_this_month: number;
  /** `null` si no se pudieron leer. */
  expenses_this_month: number | null;
  credit_cards: Array<{
    bank_name: string;
    card_name: string;
    utilization_pct: number;
    current_balance: number;
    credit_limit: number;
    /** Lo que el banco cobra de verdad en el próximo pago (el saldo menos las cuotas sin intereses aún no facturadas). */
    due_now: number;
    /** Compras a cuotas sin intereses: lo que ya ocupa el cupo pero el banco todavía no factura. */
    pending_installments: number;
    /** Del saldo, lo que es deuda propia del usuario. */
    own_balance?: number;
    /** Del saldo, lo que son compras para familiares o amigos que todavía se las deben. */
    family_balance?: number;
  }>;
}

/**
 * Construye el snapshot financiero que se inyecta en el system prompt de MiCartera
 * antes de cada llamada a Gemini. Principio no negociable: MiCartera nunca recibe
 * una pregunta sin este contexto (spec §1.1).
 *
 * Todas las queries filtran explícitamente por user_id como defensa en
 * profundidad, además de RLS (nunca confiar solo en una capa de seguridad).
 *
 * Cobertura MVP: solo módulos ya implementados (cuentas, presupuesto,
 * transacciones, tarjetas, patrimonio). Metas, préstamos familiares e
 * inversiones se agregan cuando existan esos módulos (Fase 2).
 */
export async function buildFinnContext(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<FinnContextSnapshot> {
  const today = todayIn(null);
  const startStr = periodStart(today, 'month');
  // El interés que el banco facturó en el último corte se registra ANTES de leer los saldos.
  await Promise.all([postDueInterest(supabase, today), postDueRepeats(supabase, today)]);

  const [
    { data: accounts },
    { data: budget },
    { data: netWorth },
    { data: incomes },
    expenses,
    { data: cards },
  ] = await Promise.all([
    supabase.from('accounts').select('balance').eq('user_id', userId).eq('is_archived', false),
    supabase
      .from('budgets')
      .select('id, total_allocated')
      .eq('user_id', userId)
      .lte('period_start', today)
      .gte('period_end', today)
      .maybeSingle(),
    supabase.from('v_net_worth_current').select('*').eq('user_id', userId).single(),
    supabase
      .from('income_entries')
      .select('net_amount')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .eq('is_collected', true)
      .gte('income_date', startStr),
    // Igual que el panel del inicio: con las compras a tarjeta y sin lo prestado a familiares.
    computePersonalExpenseTotal(supabase, userId, { from: startStr, to: today }).catch(() => null),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, current_balance, credit_limit, utilization_pct, currency')
      .eq('user_id', userId)
      .eq('status', 'active')
      // Solo las de crédito: la de débito no tiene límite ni deuda.
      .eq('card_type', 'credit'),
  ]);

  const [activePlans, ownership] = await Promise.all([
    fetchActivePlans(supabase),
    loadDebtOwnership(supabase, today),
  ]);
  const plansByCard = groupPlansByCard(activePlans);

  let budgetInfo: FinnContextSnapshot['budget'] = { has_active_budget: false };
  if (budget) {
    const { data: cats } = await supabase
      .from('budget_categories')
      .select('spent_amount, rollover_amount, status')
      .eq('budget_id', budget.id);
    const spent = (cats ?? []).reduce((sum, c) => sum + c.spent_amount, 0);
    const limit = budget.total_allocated + rolloverTotal(cats ?? []);
    budgetInfo = {
      has_active_budget: true,
      execution_pct: limit > 0 ? (spent / limit) * 100 : 0,
      categories_over: (cats ?? []).filter((c) => c.status === 'over').length,
      categories_warning: (cats ?? []).filter((c) => c.status === 'warning').length,
    };
  }

  return {
    liquidity: { total_balance: (accounts ?? []).reduce((sum, a) => sum + a.balance, 0) },
    budget: budgetInfo,
    net_worth: {
      total_assets: netWorth?.total_assets ?? 0,
      total_liabilities: netWorth?.total_liabilities ?? 0,
      net_worth: netWorth?.net_worth ?? 0,
    },
    income_this_month: (incomes ?? []).reduce((sum, i) => sum + i.net_amount, 0),
    expenses_this_month: expenses,
    credit_cards: (cards ?? []).map((c) => ({
      bank_name: c.bank_name,
      card_name: c.card_name,
      utilization_pct: c.utilization_pct ?? 0,
      current_balance: c.current_balance,
      credit_limit: c.credit_limit ?? 0,
      due_now: dueNow(c.current_balance, plansByCard.get(c.id) ?? [], today),
      pending_installments: pendingToBill(plansByCard.get(c.id) ?? [], today),
      ...(ownership.complete
        ? { own_balance: ownership.card(c).own, family_balance: ownership.card(c).family }
        : {}),
    })),
  };
}
