import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { dueNow, addDays, daysBetween, periodEnd, todayIn } from '@flowfinance/shared/utils';
import { peopleLabel } from '@/lib/debts/scope';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { computePersonalExpenseTotal } from '@/lib/expenses/personal-spend';
import { loadLimits } from '@/lib/limits/load';
import { REPEAT_KINDS } from '@/lib/repeats/build';
import { filingAlert, loadFilingReminder } from '@/lib/tax/filing';
import { addDaysIso, fetchActivePlans, groupPlansByCard } from '@/lib/installments/queries';

export interface DashboardAlert {
  severity: 'info' | 'warning' | 'critical';
  title: string;
  actionLabel: string;
  actionHref: string;
}

const SEVERITY_ORDER: Record<DashboardAlert['severity'], number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

/**
 * Calcula alertas de salud financiera en tiempo real, sin depender de
 * `finn_insights` (esa tabla se llena vía triggers/cron que aún no existen —
 * Fase 0.7). Estas condiciones se computan directamente sobre datos ya
 * disponibles: presupuesto, tarjetas, liquidez.
 *
 * Reutilizable: esta misma lógica alimentará el "Top 5 Alertas" de MOD-08
 * MiCartera más adelante, sin duplicar código.
 */
export async function computeDashboardAlerts(
  supabase: SupabaseClient<Database>,
  userId: string,
  /** El día donde vive el usuario: de él salen los vencimientos y el mes de los límites. */
  todayStr = todayIn(null),
  country?: string | null,
): Promise<DashboardAlert[]> {
  const alerts: DashboardAlert[] = [];
  const dayOfMonth = Number(todayStr.slice(8));
  const inThreeDays = addDays(todayStr, 3);

  // ─── Presupuesto ──────────────────────────────────────────────────────
  const { data: budget } = await supabase
    .from('budgets')
    .select('id')
    .eq('user_id', userId)
    .lte('period_start', todayStr)
    .gte('period_end', todayStr)
    .maybeSingle();

  if (!budget) {
    alerts.push({
      severity: 'info',
      title: 'Aún no tienes presupuesto para este mes',
      actionLabel: 'Crear presupuesto',
      actionHref: '/app/presupuesto/nuevo',
    });
  } else {
    const { data: cats } = await supabase
      .from('budget_categories')
      .select('status')
      .eq('budget_id', budget.id);

    const over = (cats ?? []).filter((c) => c.status === 'over').length;
    const warning = (cats ?? []).filter((c) => c.status === 'warning').length;

    if (over > 0) {
      alerts.push({
        severity: 'critical',
        title: `${over} categoría${over === 1 ? '' : 's'} de presupuesto sobregirada${over === 1 ? '' : 's'}`,
        actionLabel: 'Ver presupuesto',
        actionHref: '/app/presupuesto',
      });
    }
    if (warning > 0) {
      alerts.push({
        severity: 'warning',
        title: `${warning} categoría${warning === 1 ? '' : 's'} cerca del límite`,
        actionLabel: 'Ver presupuesto',
        actionHref: '/app/presupuesto',
      });
    }
  }

  // ─── Tarjetas de crédito ──────────────────────────────────────────────
  const { data: cards } = await supabase
    .from('credit_cards')
    .select('id, bank_name, card_name, utilization_pct, payment_due_day, current_balance, currency')
    .eq('user_id', userId)
    .eq('status', 'active')
    // Solo las de crédito tienen utilización y fecha de pago; la de débito no debe nada.
    .eq('card_type', 'credit');
  const [activePlans, ownership] = await Promise.all([
    fetchActivePlans(supabase),
    loadDebtOwnership(supabase, todayStr),
  ]);
  const plansByCard = groupPlansByCard(activePlans);

  for (const card of cards ?? []) {
    const utilization = card.utilization_pct ?? 0;
    if (utilization >= 60) {
      alerts.push({
        severity: utilization >= 90 ? 'critical' : 'warning',
        title: `${card.bank_name} ${card.card_name} al ${Math.round(utilization)}% de utilización`,
        actionLabel: 'Ver tarjetas',
        actionHref: '/app/tarjetas',
      });
    }

    if (card.current_balance > 0 && card.payment_due_day !== null) {
      const daysInMonth = Number(periodEnd(todayStr, 'month').slice(8));
      let daysUntilDue = card.payment_due_day - dayOfMonth;
      if (daysUntilDue < 0) {
        daysUntilDue = daysInMonth - dayOfMonth + card.payment_due_day;
      }
      // Con compras a cuotas sin intereses, solo cuenta lo que el banco ya habrá facturado para esa fecha de pago.
      const owedByDueDate = dueNow(
        card.current_balance,
        plansByCard.get(card.id) ?? [],
        addDaysIso(todayStr, daysUntilDue),
        todayStr,
      );
      if (daysUntilDue <= 3 && owedByDueDate > 0) {
        const { family } = ownership.cardDue(card, owedByDueDate, addDaysIso(todayStr, daysUntilDue));
        const familyNote =
          family > 0
            ? ` (${new Intl.NumberFormat('es-SV', { style: 'currency', currency: card.currency }).format(family)} de familiares)`
            : '';
        alerts.push({
          severity: daysUntilDue <= 1 ? 'critical' : 'warning',
          title: `${card.bank_name} ${card.card_name} vence en ${daysUntilDue} día${daysUntilDue === 1 ? '' : 's'}${familyNote}`,
          actionLabel: 'Registrar pago',
          actionHref: '/app/tarjetas',
        });
      }
    }
  }

  // ─── Movimientos fijos por confirmar ───────────────────────────────────
  // Los automáticos ya se anotaron al abrir la pantalla: los que quedan piden el monto o tienen la cuenta cerrada.
  const { data: dueRepeats } = await supabase
    .from('recurrings')
    .select('name')
    .eq('user_id', userId)
    .eq('is_active', true)
    .in('kind', REPEAT_KINDS)
    .lte('next_run_date', todayStr);

  if (dueRepeats && dueRepeats.length > 0) {
    alerts.push({
      severity: 'warning',
      title:
        dueRepeats.length === 1
          ? `¿Ya pasó «${dueRepeats[0]!.name}»? Falta anotarlo`
          : `${dueRepeats.length} movimientos fijos por anotar`,
      actionLabel: 'Anotar',
      actionHref: '/app/fijos',
    });
  }

  // ─── Préstamos familiares vencidos ─────────────────────────────────────
  const { data: overdueLoans } = await supabase
    .from('family_loans')
    .select('person_name')
    .eq('user_id', userId)
    .eq('status', 'active')
    .lt('agreed_payment_date', todayStr);

  if (overdueLoans && overdueLoans.length > 0) {
    alerts.push({
      severity: 'warning',
      title:
        overdueLoans.length === 1
          ? `${overdueLoans[0]!.person_name} no ha abonado su préstamo vencido`
          : `${overdueLoans.length} préstamos familiares vencidos sin abonar`,
      actionLabel: 'Ver préstamos',
      actionHref: '/app/prestamos',
    });
  }

  // ─── Préstamos con interés: cuotas vencidas sin abonar ─────────────────────────────
  const { data: activeLoanPortfolio } = await supabase
    .from('loan_portfolio')
    .select('id, borrower_name, amortization')
    .eq('user_id', userId)
    .eq('status', 'active')
    .is('deleted_at', null);

  if (activeLoanPortfolio && activeLoanPortfolio.length > 0) {
    const { data: allPayments } = await supabase
      .from('loan_payments')
      .select('loan_id')
      .in('loan_id', activeLoanPortfolio.map((l) => l.id));

    const paidCountByLoan = new Map<string, number>();
    for (const p of allPayments ?? []) {
      paidCountByLoan.set(p.loan_id, (paidCountByLoan.get(p.loan_id) ?? 0) + 1);
    }

    const overdueLoanPortfolio = activeLoanPortfolio.filter((loan) => {
      const schedule = (loan.amortization as unknown as Array<{ scheduled_date: string }>) ?? [];
      const nextInstallment = schedule[paidCountByLoan.get(loan.id) ?? 0];
      return nextInstallment && nextInstallment.scheduled_date < todayStr;
    });

    if (overdueLoanPortfolio.length > 0) {
      alerts.push({
        severity: 'warning',
        title:
          overdueLoanPortfolio.length === 1
            ? `${overdueLoanPortfolio[0]!.borrower_name} tiene una cuota vencida sin abonar`
            : `${overdueLoanPortfolio.length} préstamos con interés con cuota vencida`,
        actionLabel: 'Ver préstamos',
        actionHref: '/app/mi-cartera',
      });
    }
  }

  // ─── Límite mensual por tarjeta o cuenta ───────────────────────────────
  // Si no se pudieron leer, el resto de las alertas se muestra igual.
  const limits = await loadLimits(supabase, userId, todayStr).catch(() => []);
  for (const status of ['over', 'near'] as const) {
    const reached = limits.filter((limit) => limit.status === status);
    const [first] = reached;
    if (!first) continue;
    const plural = `${reached.length} tarjetas o cuentas`;
    alerts.push({
      severity: status === 'over' ? 'critical' : 'warning',
      title:
        status === 'over'
          ? `Pasaste tu límite del mes en ${reached.length === 1 ? first.source : plural}`
          : reached.length === 1
            ? `Llevas ${Math.round(first.pct)} % de tu límite del mes en ${first.source}`
            : `${plural} cerca de tu límite del mes`,
      actionLabel: 'Ver límites',
      actionHref: '/app/presupuesto/limites',
    });
  }

  // ─── Deudas propias: próximo pago vencido o cercano ────────────────────
  const { data: dueDebts } = await supabase
    .from('debts')
    .select('id, name, next_payment_date, current_balance, original_amount, currency')
    .eq('user_id', userId)
    .eq('status', 'active')
    .is('deleted_at', null)
    .not('next_payment_date', 'is', null)
    .lte('next_payment_date', inThreeDays);

  if (dueDebts && dueDebts.length > 0) {
    const people = peopleLabel(ownership.debt(dueDebts[0]!));
    const anyOverdue = dueDebts.some((d) => d.next_payment_date! < todayStr);
    alerts.push({
      severity: anyOverdue ? 'critical' : 'warning',
      title:
        dueDebts.length === 1
          ? `Pago de "${dueDebts[0]!.name}"${people ? ` (${people.toLowerCase().slice(0, 1)}${people.slice(1)})` : ''} ${dueDebts[0]!.next_payment_date! < todayStr ? 'vencido' : 'próximo'}`
          : `${dueDebts.length} pagos de deudas vencidos o próximos`,
      actionLabel: 'Ver deudas',
      actionHref: '/app/deudas',
    });
  }

  // ─── Declaración de renta ───────────────────────────────────────────────
  const filing = await loadFilingReminder(supabase, userId, country, todayStr).catch(() => null);
  if (filing) {
    alerts.push({
      ...filingAlert(filing),
      actionLabel: 'Ver impuesto',
      actionHref: `/app/ingresos/renta?anio=${filing.year}`,
    });
  }

  // ─── Viajes próximos ────────────────────────────────────────────────────
  const { data: upcomingTrips } = await supabase
    .from('trips')
    .select('id, destination, start_date')
    .eq('user_id', userId)
    .in('status', ['planning', 'active'])
    .gte('start_date', todayStr)
    .lte('start_date', addDays(todayStr, 7));

  if (upcomingTrips && upcomingTrips.length > 0) {
    const next = upcomingTrips[0]!;
    const daysUntil = daysBetween(todayStr, next.start_date);
    alerts.push({
      severity: 'info',
      title:
        upcomingTrips.length === 1
          ? `Tu viaje a ${next.destination} empieza en ${daysUntil} día${daysUntil === 1 ? '' : 's'}`
          : `${upcomingTrips.length} viajes próximos, el primero a ${next.destination}`,
      actionLabel: 'Ver viaje',
      actionHref: `/app/viajes/${next.id}`,
    });
  }

  // ─── Suscripciones por cobrarse pronto ─────────────────────────────────
  const { data: upcomingSubs } = await supabase
    .from('subscriptions')
    .select('service_name')
    .eq('user_id', userId)
    .eq('is_active', true)
    .gte('next_charge_date', todayStr)
    .lte('next_charge_date', inThreeDays);

  if (upcomingSubs && upcomingSubs.length > 0) {
    alerts.push({
      severity: 'info',
      title:
        upcomingSubs.length === 1
          ? `${upcomingSubs[0]!.service_name} se cobra en los próximos días`
          : `${upcomingSubs.length} suscripciones se cobran en los próximos días`,
      actionLabel: 'Ver suscripciones',
      actionHref: '/app/suscripciones',
    });
  }

  // ─── Liquidez vs. gasto promedio ──────────────────────────────────────
  const { data: accounts } = await supabase
    .from('accounts')
    .select('balance')
    .eq('user_id', userId)
    .eq('is_archived', false)
    .in('type', ['checking', 'savings', 'cash', 'digital_wallet']);

  const liquidBalance = (accounts ?? []).reduce((sum, a) => sum + a.balance, 0);

  // Si no se pudieron leer los gastos, se omite solo esta alerta.
  const pastExpensesTotal = await computePersonalExpenseTotal(supabase, userId, {
    from: addDays(todayStr, -90),
    to: todayStr,
  }).catch(() => 0);

  const avgMonthlyExpense = pastExpensesTotal / 3;

  if (avgMonthlyExpense > 0 && liquidBalance < avgMonthlyExpense * 0.5) {
    alerts.push({
      severity: 'warning',
      title: 'Tu liquidez está por debajo de medio mes de gasto promedio',
      actionLabel: 'Ver cuentas',
      actionHref: '/app/cuentas',
    });
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]).slice(0, 5);
}
