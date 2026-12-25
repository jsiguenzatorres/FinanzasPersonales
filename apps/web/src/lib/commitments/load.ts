import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { addDays, periodStart, shiftPeriod } from '@flowfinance/shared/utils';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { readAllPages } from '@/lib/read-all-pages';
import { textKey } from '@/lib/text-key';
import {
  CARD_KIND,
  DEBT_KIND,
  FactGroups,
  INTEREST_MONTHS,
  buildCommitments,
  planTerms,
  shareSplit,
  zeroRateSavings,
  type CommitmentCard,
  type CommitmentDebt,
  type CommitmentGroup,
  type CommitmentPlan,
  type InterestData,
  type OriginShare,
  type PaidInterest,
} from './facts';

type Client = SupabaseClient<Database>;

const PLAN_COLUMNS =
  'id, card_id, transaction_id, description, total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status';

function required<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error) throw new Error('No se pudieron leer tus deudas.');
  return result.data ?? [];
}

async function loadBase(supabase: Client) {
  const [plans, cards, debts] = await Promise.all([
    readAllPages<CommitmentPlan>((from, to) =>
      supabase
        .from('cc_installment_plans')
        .select(PLAN_COLUMNS)
        .neq('status', 'cancelled')
        .order('id')
        .range(from, to),
    ),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, currency, interest_rate_annual')
      .then(required),
    supabase
      .from('debts')
      .select(
        'id, name, currency, current_balance, original_amount, interest_rate_annual, monthly_payment, next_payment_date, status',
      )
      .is('deleted_at', null)
      .then(required),
  ]);
  return {
    plans,
    cards: cards.map((card): CommitmentCard => ({
      ...card,
      name: `${card.bank_name} ${card.card_name}`,
    })),
    debts,
  };
}

/** Las cuotas de tarjeta y mensualidades de créditos que vienen, una entrada por moneda. */
export async function loadCommitments(
  supabase: Client,
  today: string,
): Promise<{ groups: CommitmentGroup[]; complete: boolean }> {
  const [{ plans, cards, debts }, ownership] = await Promise.all([
    loadBase(supabase),
    loadDebtOwnership(supabase, today),
  ]);
  const groups = buildCommitments(
    {
      plans,
      cards,
      debts: debts.filter((debt) => debt.status === 'active'),
      planSplit: (plan, pending) => ownership.plan(plan, pending),
      debtSplit: (debt: CommitmentDebt) => ownership.debt(debt),
    },
    today,
  );
  return { groups, complete: ownership.complete };
}

/**
 * Lo que cuestan los intereses. Cada interés ya pagado se reparte según para quién fue la compra o el crédito, aunque
 * esa persona ya haya terminado de pagar; el interés de una tarjeta que no viene de una compra a cuotas es propio.
 */
export async function loadInterest(supabase: Client, today: string): Promise<InterestData> {
  const from = shiftPeriod(periodStart(today, 'month'), 'month', 1 - INTEREST_MONTHS);
  const [{ plans, cards, debts }, commitments, charges, postings, payments, loans] =
    await Promise.all([
      loadBase(supabase),
      loadCommitments(supabase, today),
      readAllPages<{
        id: string;
        amount: number;
        currency: string;
        card_id: string | null;
        transaction_date: string;
      }>((a, b) =>
        supabase
          .from('transactions')
          .select('id, amount, currency, card_id, transaction_date')
          .eq('kind', 'interest_paid')
          .neq('status', 'void')
          .is('deleted_at', null)
          .gte('transaction_date', from)
          .lt('transaction_date', addDays(today, 1))
          .order('id')
          .range(a, b),
      ),
      readAllPages<{ transaction_id: string | null; plan_id: string }>((a, b) =>
        supabase
          .from('cc_installment_interest_postings')
          .select('transaction_id, plan_id')
          .order('id')
          .range(a, b),
      ),
      readAllPages<{
        id: string;
        debt_id: string;
        interest_portion: number;
        payment_date: string;
      }>((a, b) =>
        supabase
          .from('debt_payments')
          .select('id, debt_id, interest_portion, payment_date')
          .gt('interest_portion', 0)
          .gte('payment_date', from)
          .lt('payment_date', addDays(today, 1))
          .order('id')
          .range(a, b),
      ),
      readAllPages<{
        id: string;
        person_name: string;
        original_amount: number;
        linked_amount: number | null;
        transaction_id: string | null;
        funded_by_debt_id: string | null;
      }>((a, b) =>
        supabase
          .from('family_loans')
          .select(
            'id, person_name, original_amount, linked_amount, transaction_id, funded_by_debt_id',
          )
          .order('id')
          .range(a, b),
      ),
    ]);

  // Para quién se hizo cada compra y cada crédito.
  const sharesByOrigin = new Map<string, OriginShare[]>();
  const planTotal = new Map(plans.map((p) => [p.transaction_id, p.total_amount]));
  const debtById = new Map(debts.map((debt) => [debt.id, debt]));
  for (const loan of loans) {
    const origin = loan.funded_by_debt_id ?? loan.transaction_id;
    const total = loan.funded_by_debt_id
      ? debtById.get(loan.funded_by_debt_id)?.original_amount
      : planTotal.get(loan.transaction_id);
    if (!origin || !total) continue;
    const own = loan.funded_by_debt_id ? loan.original_amount : (loan.linked_amount ?? total);
    const name = loan.person_name.trim() || 'Sin nombre';
    sharesByOrigin.set(origin, [
      ...(sharesByOrigin.get(origin) ?? []),
      { key: textKey('p', name), name, share: Math.min(1, own / total) },
    ]);
  }

  const planById = new Map(plans.map((plan) => [plan.id, plan]));
  const planOfCharge = new Map(postings.map((p) => [p.transaction_id, p.plan_id]));
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const interests: PaidInterest[] = [
    ...charges
      .filter((charge) => charge.card_id)
      .map((charge) => ({
        id: charge.id,
        date: charge.transaction_date,
        amount: charge.amount,
        currency: charge.currency,
        from: {
          type: 'card' as const,
          id: charge.card_id!,
          planId: planOfCharge.get(charge.id) ?? null,
        },
      })),
    ...payments.map((payment) => ({
      id: payment.id,
      date: payment.payment_date,
      amount: payment.interest_portion,
      currency: debtById.get(payment.debt_id)?.currency ?? 'USD',
      from: { type: 'debt' as const, id: payment.debt_id },
    })),
  ];

  const paid = new FactGroups();
  for (const interest of interests) {
    const common = { n: interest.id, date: interest.date };
    if (interest.from.type === 'debt') {
      const debt = debtById.get(interest.from.id);
      const name = debt?.name ?? 'Crédito eliminado';
      paid.add('facts', interest.currency, {
        ...common,
        id: `${debt ? 'd' : 'x'}:${interest.from.id}`,
        kind: DEBT_KIND,
        source: { key: interest.from.id, label: name },
        name,
        terms: { key: 'credit', label: 'Mensualidad de crédito' },
        split: shareSplit(interest.amount, sharesByOrigin.get(interest.from.id) ?? []),
      });
      continue;
    }
    const plan = interest.from.planId ? planById.get(interest.from.planId) : undefined;
    paid.add('facts', interest.currency, {
      ...common,
      id: plan ? `q:${plan.id}` : `x:${interest.from.id}`,
      kind: plan ? CARD_KIND : { key: 'revolving', label: 'Intereses de la tarjeta' },
      source: {
        key: interest.from.id,
        label: cardById.get(interest.from.id)?.name ?? 'Otra tarjeta',
      },
      name: plan?.description ?? 'Interés de la tarjeta',
      terms: plan ? planTerms(plan) : { key: 'single', label: 'Un solo pago' },
      split: shareSplit(
        interest.amount,
        plan?.transaction_id ? (sharesByOrigin.get(plan.transaction_id) ?? []) : [],
      ),
    });
  }

  const { savings, unknown } = zeroRateSavings(plans, cards, (plan) =>
    plan.transaction_id ? (sharesByOrigin.get(plan.transaction_id) ?? []) : [],
  );
  return {
    paid: paid.result(['facts']).map(({ currency, labels, facts }) => ({
      currency,
      labels,
      facts: facts.facts,
    })),
    upcoming: commitments.groups,
    savings,
    savingsUnknown: unknown,
    from,
    complete: commitments.complete,
  };
}
