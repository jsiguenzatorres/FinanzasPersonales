import type { SupabaseClient } from '@supabase/supabase-js';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import type { Database } from '@flowfinance/shared/types';

function resolvePeriod(period: string): { start: string; end: string } {
  const now = new Date();

  if (period === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }

  if (period === 'last_30_days') {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    return { start: start.toISOString().slice(0, 10), end: now.toISOString().slice(0, 10) };
  }

  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/**
 * Despacha y ejecuta una tool invocada por Gemini. Todas las queries usan el
 * cliente Supabase autenticado del usuario Y filtran explícitamente por
 * user_id como defensa en profundidad además de RLS.
 * Spec: docs/modules/mod-08-finn.md §5, §12.5 (seguridad crítica).
 */
export async function executeFinnTool(
  supabase: SupabaseClient<Database>,
  userId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  switch (toolName) {
    case 'get_account_balances': {
      const { data } = await supabase
        .from('accounts')
        .select('name, type, balance, currency')
        .eq('user_id', userId)
        .eq('is_archived', false);
      return { accounts: data ?? [] };
    }

    case 'get_category_spending': {
      const categoryName = String(args.category_name ?? '');
      const period = String(args.period ?? 'current_month');
      const { start, end } = resolvePeriod(period);

      // Si el usuario le puso su propio nombre a una categoría del sistema, se busca primero ese nombre;
      // si no, el de la categoría.
      const { data: renamed } = await supabase
        .from('user_category_overrides')
        .select('category_id')
        .eq('user_id', userId)
        .ilike('name', categoryName)
        .limit(1);

      let categoryId = renamed?.[0]?.category_id;
      if (!categoryId) {
        const { data: categories } = await supabase
          .from('categories')
          .select('id')
          .ilike('name', categoryName)
          .limit(1);
        categoryId = categories?.[0]?.id;
      }

      if (!categoryId) {
        return { error: `No encontré la categoría "${categoryName}"` };
      }

      const { data: txs } = await supabase
        .from('transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('category_id', categoryId)
        .in('kind', ['expense', 'cc_charge'])
        .is('deleted_at', null)
        .gte('transaction_date', start)
        .lte('transaction_date', end);

      const spent = (txs ?? []).reduce((sum, t) => sum + t.amount, 0);
      return { category: categoryName, spent, period };
    }

    case 'get_budget_status': {
      const today = new Date().toISOString().slice(0, 10);
      const { data: budget } = await supabase
        .from('budgets')
        .select('id, mode, total_income_expected, total_allocated, period_start, period_end')
        .eq('user_id', userId)
        .lte('period_start', today)
        .gte('period_end', today)
        .maybeSingle();

      if (!budget) return { has_active_budget: false };

      const { data: cats } = await supabase
        .from('budget_categories')
        .select('spent_amount, status')
        .eq('budget_id', budget.id);

      const totalSpent = (cats ?? []).reduce((sum, c) => sum + c.spent_amount, 0);

      return {
        has_active_budget: true,
        mode: budget.mode,
        total_allocated: budget.total_allocated,
        total_spent: totalSpent,
        execution_pct:
          budget.total_allocated > 0 ? Math.round((totalSpent / budget.total_allocated) * 100) : 0,
        categories_over: (cats ?? []).filter((c) => c.status === 'over').length,
        categories_warning: (cats ?? []).filter((c) => c.status === 'warning').length,
      };
    }

    case 'get_recent_transactions': {
      const limit = Math.min(Number(args.limit ?? 10) || 10, 30);
      const { data } = await supabase
        .from('transactions')
        .select('amount, currency, merchant_name, description, transaction_date, kind')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('transaction_date', { ascending: false })
        .limit(limit);
      return { transactions: data ?? [] };
    }

    case 'get_net_worth': {
      const { data } = await supabase.from('v_net_worth_current').select('*').eq('user_id', userId).single();
      return (
        data ?? {
          total_assets: 0,
          total_liabilities: 0,
          net_worth: 0,
        }
      );
    }

    case 'get_family_loans': {
      const status = String(args.status ?? 'active');
      let query = supabase
        .from('family_loans')
        .select('person_name, relationship, balance, original_amount, currency, delivery_date, agreed_payment_date, status')
        .eq('user_id', userId)
        .order('balance', { ascending: false });

      if (status !== 'all') {
        query = query.eq('status', status);
      }

      const { data } = await query;
      const today = new Date().toISOString().slice(0, 10);
      const loans = (data ?? []).map((l) => ({
        ...l,
        is_overdue: l.status === 'active' && !!l.agreed_payment_date && l.agreed_payment_date < today,
      }));

      return {
        loans,
        total_pending: loans.filter((l) => l.status === 'active').reduce((sum, l) => sum + l.balance, 0),
      };
    }

    case 'get_goals': {
      const status = String(args.status ?? 'active');
      let query = supabase
        .from('goals')
        .select('name, type, current_amount, target_amount, progress_pct, currency, target_date, auto_contribution_pct, status')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('priority', { ascending: true });

      if (status !== 'all') {
        query = query.eq('status', status as 'active' | 'paused' | 'completed' | 'abandoned');
      }

      const { data } = await query;
      return { goals: data ?? [] };
    }

    case 'get_subscriptions': {
      const activeOnly = args.active_only !== false;
      let query = supabase
        .from('subscriptions')
        .select('service_name, plan, amount, currency, frequency, next_charge_date, usage_score, is_active')
        .eq('user_id', userId)
        .order('next_charge_date', { ascending: true });

      if (activeOnly) query = query.eq('is_active', true);

      const { data } = await query;
      const subs = data ?? [];
      const monthlyFactor: Record<string, number> = {
        daily: 30,
        weekly: 4.33,
        biweekly: 2.17,
        monthly: 1,
        bimonthly: 0.5,
        quarterly: 1 / 3,
        semiannual: 1 / 6,
        annual: 1 / 12,
      };
      const monthlyTotal = subs.reduce((sum, s) => sum + s.amount * (monthlyFactor[s.frequency] ?? 1), 0);

      return { subscriptions: subs, monthly_total_approx: Math.round(monthlyTotal * 100) / 100 };
    }

    case 'get_investments': {
      const { data } = await supabase
        .from('investments')
        .select('name, ticker, type, currency, quantity, current_value, total_invested')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('current_value', { ascending: false });

      const investments = (data ?? []).map((i) => ({
        ...i,
        unrealized_pnl: (i.current_value ?? 0) - (i.total_invested ?? 0),
      }));

      const totalValue = investments.reduce((sum, i) => sum + (i.current_value ?? 0), 0);
      const totalInvested = investments.reduce((sum, i) => sum + (i.total_invested ?? 0), 0);

      return {
        investments,
        total_value: Math.round(totalValue * 100) / 100,
        total_unrealized_pnl: Math.round((totalValue - totalInvested) * 100) / 100,
      };
    }

    case 'get_loan_portfolio': {
      const status = String(args.status ?? 'active');
      let query = supabase
        .from('loan_portfolio')
        .select(
          'id, borrower_name, principal, currency, interest_rate_monthly, interest_type, term_months, balance_pending, amount_collected, total_to_collect, late_count, status, amortization',
        )
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('balance_pending', { ascending: false });

      if (status !== 'all') {
        query = query.eq(
          'status',
          status as 'active' | 'paid' | 'defaulted' | 'restructured' | 'written_off',
        );
      }

      const { data } = await query;
      const loans = data ?? [];
      const loanIds = loans.map((l) => l.id);

      const { data: allPayments } =
        loanIds.length > 0
          ? await supabase.from('loan_payments').select('loan_id').in('loan_id', loanIds)
          : { data: [] };

      const paidCountByLoan = new Map<string, number>();
      for (const p of allPayments ?? []) {
        paidCountByLoan.set(p.loan_id, (paidCountByLoan.get(p.loan_id) ?? 0) + 1);
      }

      const today = new Date().toISOString().slice(0, 10);
      const result = loans.map((loan) => {
        const paidCount = paidCountByLoan.get(loan.id) ?? 0;
        const schedule = (loan.amortization as unknown as Array<{ scheduled_date: string }>) ?? [];
        const nextInstallment = schedule[paidCount];
        return {
          borrower_name: loan.borrower_name,
          principal: loan.principal,
          currency: loan.currency,
          interest_rate_monthly: loan.interest_rate_monthly,
          interest_type: loan.interest_type,
          balance_pending: loan.balance_pending,
          amount_collected: loan.amount_collected,
          total_to_collect: loan.total_to_collect,
          installments_paid: paidCount,
          installments_total: loan.term_months,
          late_count: loan.late_count,
          status: loan.status,
          is_overdue: loan.status === 'active' && !!nextInstallment && nextInstallment.scheduled_date < today,
        };
      });

      return {
        loans: result,
        total_pending: result.filter((l) => l.status === 'active').reduce((sum, l) => sum + l.balance_pending, 0),
      };
    }

    case 'get_debts': {
      const status = String(args.status ?? 'active');
      let query = supabase
        .from('debts')
        .select(
          'id, name, creditor, type, current_balance, original_amount, currency, interest_rate_annual, next_payment_date, next_payment_amount, strategy, payoff_priority, status',
        )
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('payoff_priority', { ascending: true, nullsFirst: false });

      if (status !== 'all') {
        query = query.eq(
          'status',
          status as 'active' | 'paid' | 'defaulted' | 'restructured' | 'written_off',
        );
      }

      const { data } = await query;
      const ownership = await loadDebtOwnership(supabase);
      const debts = (data ?? []).map(({ id, ...d }) => {
        const split = ownership.debt({ id, ...d });
        return { ...d, own_balance: split.own, family_balance: split.family, for_people: split.people };
      });
      const activeDebts = debts.filter((d) => d.status === 'active');
      const today = new Date().toISOString().slice(0, 10);

      return {
        debts: debts.map((d) => ({
          ...d,
          is_overdue: d.status === 'active' && !!d.next_payment_date && d.next_payment_date < today,
        })),
        total_owed: activeDebts.reduce((sum, d) => sum + d.current_balance, 0),
        total_own: activeDebts.reduce((sum, d) => sum + d.own_balance, 0),
        total_for_family: activeDebts.reduce((sum, d) => sum + d.family_balance, 0),
        // Falso: no se pudieron leer los préstamos y todo aparece como propio sin saberlo.
        ownership_known: ownership.complete,
      };
    }

    case 'get_trips': {
      const status = String(args.status ?? '');
      let query = supabase
        .from('trips')
        .select('destination, start_date, end_date, budget, budget_currency, actual_spent, status, destination_info')
        .eq('user_id', userId)
        .order('start_date', { ascending: true });

      if (status && status !== 'all') {
        query = query.eq('status', status as 'planning' | 'active' | 'completed' | 'cancelled');
      } else if (!status) {
        query = query.in('status', ['planning', 'active']);
      }

      const { data } = await query;
      const trips = (data ?? []).map((t) => {
        const info = t.destination_info as { weather?: { avg_high_c: number; avg_low_c: number; is_forecast: boolean } } | null;
        return {
          destination: t.destination,
          start_date: t.start_date,
          end_date: t.end_date,
          budget: t.budget,
          budget_currency: t.budget_currency,
          actual_spent: t.actual_spent,
          status: t.status,
          weather: info?.weather ?? null,
        };
      });

      return { trips };
    }

    default:
      return { error: `Herramienta desconocida: ${toolName}` };
  }
}
