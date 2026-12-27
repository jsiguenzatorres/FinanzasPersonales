import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import {
  dueNow,
  nextOccurrenceOfDayOfMonth,
  splitLike,
  type DebtScope,
  type DebtSplit,
  addDays,
  todayIn,
} from '@flowfinance/shared/utils';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { fetchActivePlans, groupPlansByCard, type InstallmentPlan } from '@/lib/installments/queries';
import { postDueInterest } from '@/lib/installments/interest';
import { postDueRepeats } from '@/lib/repeats/post';
import { REPEAT_KINDS, scheduleOf } from '@/lib/repeats/build';
import { occurrences } from '@/lib/repeats/schedule';

export type CalendarEventType =
  | 'income'
  | 'recurring'
  | 'card_payment'
  | 'subscription'
  | 'debt'
  | 'loan_portfolio'
  | 'family_loan'
  | 'goal_deadline';

export interface CalendarEvent {
  date: string;
  type: CalendarEventType;
  title: string;
  amount: number | null;
  currency: string;
  href: string;
  /** En los pagos de tarjetas y créditos: qué parte es propia y cuál de familiares. */
  split?: DebtSplit;
}

/**
 * Los eventos de una vista. En «familiares» quedan su parte de los pagos y lo que ellos deben devolver; en «propias»,
 * todo lo demás, con los pagos compartidos reducidos a la parte del usuario.
 */
export function scopeEvents(events: readonly CalendarEvent[], scope: DebtScope): CalendarEvent[] {
  if (scope === 'all') return [...events];
  return events.flatMap((event) => {
    if (event.type === 'family_loan') return scope === 'family' ? [event] : [];
    if (!event.split) return scope === 'own' ? [event] : [];
    const amount = scope === 'own' ? event.split.own : event.split.family;
    if (event.split.family === 0) return scope === 'own' ? [event] : [];
    // Sin monto conocido, el reparto solo dice de quién es el pago.
    return amount > 0 ? [{ ...event, amount: event.amount === null ? null : amount }] : [];
  });
}

const WINDOW_DAYS = 60;

/**
 * Junta las 8 fuentes de eventos financieros con fecha (§1.2 de
 * docs/modules/mod-20-calendario-maestro.md) en una sola lista ordenada.
 * Ninguna de estas queries es nueva lógica de negocio — solo lee lo que ya
 * existe en cada módulo y lo normaliza a una forma común.
 */
export async function getUpcomingCalendarEvents(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<CalendarEvent[]> {
  const todayStr = todayIn(null);
  // El interés que el banco facturó en el último corte se registra ANTES de leer los saldos de las tarjetas.
  await Promise.all([postDueInterest(supabase, todayStr), postDueRepeats(supabase, todayStr)]);
  return readCalendarEvents(supabase, userId, todayStr, addDays(todayStr, WINDOW_DAYS), {
    plans: fetchActivePlans(supabase),
    ownership: loadDebtOwnership(supabase, todayStr),
  });
}

/**
 * Lee los eventos sin escribir nada. Todas las consultas filtran por `userId`: el aviso diario la llama con la llave de
 * servicio, que ve los datos de todos.
 */
export async function readCalendarEvents(
  supabase: SupabaseClient<Database>,
  userId: string,
  todayStr: string,
  windowEndStr: string,
  sources: {
    /** Compras a cuotas de ese usuario: el banco solo cobra las cuotas ya facturadas. */
    plans: PromiseLike<InstallmentPlan[]>;
    /** De quién es cada pago. Sin esto, los eventos salen sin reparto. */
    ownership?: ReturnType<typeof loadDebtOwnership>;
  },
): Promise<CalendarEvent[]> {
  const [
    { data: pendingIncome },
    { data: recurrings },
    { data: cards },
    { data: subscriptions },
    { data: debts },
    { data: activeLoanPortfolio },
    { data: familyLoans },
    { data: goals },
    installmentPlans,
    ownership,
  ] = await Promise.all([
    supabase
      .from('income_entries')
      .select('source_name, net_amount, currency, expected_date')
      .eq('user_id', userId)
      .eq('is_collected', false)
      .is('deleted_at', null)
      .not('expected_date', 'is', null)
      .lte('expected_date', windowEndStr),
    supabase
      .from('recurrings')
      .select(
        'id, name, amount, currency, next_run_date, end_date, kind, frequency, day_of_month, source_metadata',
      )
      .eq('user_id', userId)
      .eq('is_active', true)
      .in('kind', REPEAT_KINDS)
      .lte('next_run_date', windowEndStr),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, payment_due_day, current_balance, currency')
      .eq('user_id', userId)
      .eq('status', 'active')
      // La tarjeta de débito no tiene fecha de pago.
      .eq('card_type', 'credit'),
    supabase
      .from('subscriptions')
      .select('id, service_name, amount, currency, next_charge_date')
      .eq('user_id', userId)
      .eq('is_active', true)
      .lte('next_charge_date', windowEndStr),
    supabase
      .from('debts')
      .select(
        'id, name, next_payment_date, next_payment_amount, currency, current_balance, original_amount',
      )
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('deleted_at', null)
      .not('next_payment_date', 'is', null)
      .lte('next_payment_date', windowEndStr),
    supabase
      .from('loan_portfolio')
      .select('id, borrower_name, currency, amortization')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('deleted_at', null),
    supabase
      .from('family_loans')
      .select('id, person_name, balance, currency, agreed_payment_date')
      .eq('user_id', userId)
      .eq('status', 'active')
      .not('agreed_payment_date', 'is', null)
      .lte('agreed_payment_date', windowEndStr),
    supabase
      .from('goals')
      .select('id, name, target_amount, currency, target_date')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('deleted_at', null)
      .not('target_date', 'is', null)
      .lte('target_date', windowEndStr),
    sources.plans,
    sources.ownership,
  ]);
  const plansByCard = groupPlansByCard(installmentPlans);
  const loanIds = (activeLoanPortfolio ?? []).map((loan) => loan.id);
  const { data: loanPayments } =
    loanIds.length > 0
      ? await supabase.from('loan_payments').select('loan_id').in('loan_id', loanIds)
      : { data: [] };

  const events: CalendarEvent[] = [];

  for (const inc of pendingIncome ?? []) {
    events.push({
      date: inc.expected_date!,
      type: 'income',
      title: `Ingreso esperado: ${inc.source_name}`,
      amount: inc.net_amount,
      currency: inc.currency,
      href: '/app/ingresos',
    });
  }

  for (const rec of recurrings ?? []) {
    for (const date of occurrences(rec.next_run_date, scheduleOf(rec), windowEndStr, rec.end_date)) {
      events.push({
        date,
        type: 'recurring',
        title: rec.kind === 'income' ? `Ingreso: ${rec.name}` : rec.name,
        amount: rec.amount,
        currency: rec.currency,
        href: '/app/fijos',
      });
    }
  }

  for (const card of cards ?? []) {
    if (card.payment_due_day === null) continue;
    const dueDate = nextOccurrenceOfDayOfMonth(card.payment_due_day, new Date(`${todayStr}T00:00:00Z`));
    if (dueDate > windowEndStr || card.current_balance <= 0) continue;
    // Lo que se paga ese día: el saldo menos las cuotas que para entonces el banco aún no habrá facturado.
    const amountDue = dueNow(
      card.current_balance,
      plansByCard.get(card.id) ?? [],
      dueDate,
      todayStr,
    );
    if (amountDue <= 0) continue;
    events.push({
      date: dueDate,
      type: 'card_payment',
      title: `Pago de ${card.bank_name} ${card.card_name}`,
      amount: amountDue,
      currency: card.currency,
      href: '/app/tarjetas',
      split: ownership?.cardDue(card, amountDue, dueDate),
    });
  }

  for (const sub of subscriptions ?? []) {
    events.push({
      date: sub.next_charge_date,
      type: 'subscription',
      title: sub.service_name,
      amount: sub.amount,
      currency: sub.currency,
      href: `/app/suscripciones/${sub.id}`,
    });
  }

  for (const debt of debts ?? []) {
    events.push({
      date: debt.next_payment_date!,
      type: 'debt',
      title: `Pago de ${debt.name}`,
      amount: debt.next_payment_amount,
      currency: debt.currency,
      href: `/app/deudas/${debt.id}`,
      // Sin monto del próximo pago se usa el reparto del saldo: alcanza para saber de quién es.
      split:
        ownership &&
        (debt.next_payment_amount === null
          ? ownership.debt(debt)
          : splitLike(ownership.debt(debt), debt.next_payment_amount)),
    });
  }

  for (const loan of activeLoanPortfolio ?? []) {
    const schedule = (loan.amortization as unknown as Array<{ scheduled_date: string; payment: number }>) ?? [];
    // Una cuota que ya pagó por adelantado no se vuelve a cobrar.
    const paid = (loanPayments ?? []).filter((payment) => payment.loan_id === loan.id).length;
    const nextInstallment = schedule.slice(paid).find((i) => i.scheduled_date >= todayStr);
    if (!nextInstallment || nextInstallment.scheduled_date > windowEndStr) continue;
    events.push({
      date: nextInstallment.scheduled_date,
      type: 'loan_portfolio',
      title: `Cuota de ${loan.borrower_name}`,
      amount: nextInstallment.payment,
      currency: loan.currency,
      href: `/app/mi-cartera/${loan.id}`,
    });
  }

  for (const fl of familyLoans ?? []) {
    events.push({
      date: fl.agreed_payment_date!,
      type: 'family_loan',
      title: `${fl.person_name} te debe devolver`,
      amount: fl.balance,
      currency: fl.currency,
      href: `/app/prestamos/${fl.id}`,
    });
  }

  for (const goal of goals ?? []) {
    events.push({
      date: goal.target_date!,
      type: 'goal_deadline',
      title: `Fecha límite: ${goal.name}`,
      amount: goal.target_amount,
      currency: goal.currency,
      href: `/app/metas/${goal.id}`,
    });
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}
