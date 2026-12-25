import {
  debtCommitments,
  financedTerms,
  installmentCommitments,
  splitBalance,
  splitLike,
  type CommittedPayment,
  type DebtSplit,
  type Fact,
} from '@flowfinance/shared/utils';
import { ME_KEY, NONE_KEY, emptyLabels, type PanelLabels } from '@/lib/dashboard/panel/facts';
import { TERMS_LABELS, planLabel, termsOf } from '@/lib/installments/terms';
import { textKey } from '@/lib/text-key';

export interface CommitmentPlan {
  id: string;
  card_id: string;
  transaction_id: string | null;
  description: string;
  total_amount: number;
  installments_count: number;
  installment_amount: number;
  interest_rate_annual: number;
  first_billing_date: string;
  status: string;
}

export interface CommitmentDebt {
  id: string;
  name: string;
  currency: string;
  current_balance: number;
  original_amount: number;
  interest_rate_annual: number;
  monthly_payment: number | null;
  next_payment_date: string | null;
}

export interface CommitmentCard {
  id: string;
  name: string;
  currency: string;
  interest_rate_annual: number;
}

export interface CommitmentGroup {
  currency: string;
  /** Un hecho por pago futuro; si es de varias personas, uno por cada una. */
  facts: Fact[];
  /** Los intereses que van dentro de esos pagos. */
  interest: Fact[];
  labels: PanelLabels;
  /** Créditos sin mensualidad anotada: no se pueden proyectar. */
  withoutPayment: string[];
  /** Créditos cuya mensualidad no alcanza para terminar de pagarlos. */
  endless: string[];
}

const CREDIT_TERMS = 'credit';
const last = (payments: readonly CommittedPayment[]) => payments[payments.length - 1];

/** Junta los hechos por moneda y les pone nombre. Lo comparten las cuotas por mes y el costo de los intereses. */
export class FactGroups {
  private readonly groups = new Map<string, { labels: PanelLabels; lists: Map<string, Fact[]> }>();

  add(
    list: string,
    currency: string,
    item: {
      /** `tipo:id` de la compra o el crédito: con él se abre su pantalla. */
      id: string;
      n: number | string;
      date: string;
      kind: { key: string; label: string };
      source: { key: string; label: string };
      name: string;
      terms: { key: string; label: string };
      note?: string;
      split: DebtSplit;
    },
  ): void {
    const { labels, lists } = this.group(currency);
    const facts = lists.get(list) ?? [];
    lists.set(list, facts);
    labels.category[item.kind.key] = item.kind.label;
    labels.group[item.kind.key] = item.kind.label;
    labels.payment[item.source.key] = item.source.label;
    labels.terms[item.terms.key] = item.terms.label;
    labels.moneyClass[NONE_KEY] = 'No aplica';
    labels.space[NONE_KEY] = 'Personal';
    const merchant = textKey('m', item.id);
    labels.merchant[merchant] = item.name;

    const parts = [
      { key: ME_KEY, name: labels.person[ME_KEY]!, amount: item.split.own },
      ...item.split.people,
    ];
    for (const part of parts) {
      if (part.amount <= 0) continue;
      labels.person[part.key] = part.name;
      facts.push({
        id: `${item.id}:${item.n}:${part.key}`,
        flow: 'expense',
        date: item.date,
        amount: part.amount,
        category: item.kind.key,
        group: item.kind.key,
        moneyClass: NONE_KEY,
        payment: item.source.key,
        terms: item.terms.key,
        merchant,
        space: NONE_KEY,
        person: part.key,
        label: part.key === ME_KEY ? item.name : `${item.name} · ${part.name}`,
        ...(item.note ? { note: item.note } : {}),
      });
    }
  }

  private group(currency: string) {
    const existing = this.groups.get(currency);
    if (existing) return existing;
    const created = { labels: emptyLabels(), lists: new Map<string, Fact[]>() };
    this.groups.set(currency, created);
    return created;
  }

  /** De la moneda con más hechos a la que tiene menos. */
  result<K extends string>(lists: readonly K[]) {
    const size = (g: { lists: Map<string, Fact[]> }) =>
      [...g.lists.values()].reduce((sum, facts) => sum + facts.length, 0);
    return [...this.groups]
      .sort((a, b) => size(b[1]) - size(a[1]) || a[0].localeCompare(b[0]))
      .map(([currency, group]) => ({
        currency,
        labels: group.labels,
        facts: Object.fromEntries(lists.map((key) => [key, group.lists.get(key) ?? []])) as Record<
          K,
          Fact[]
        >,
      }));
  }
}

export const planTerms = (plan: CommitmentPlan) => {
  const key = termsOf(plan);
  return { key, label: TERMS_LABELS[key] };
};
export const CARD_KIND = { key: 'card', label: 'Cuotas de tarjeta' };
export const DEBT_KIND = { key: 'debt', label: 'Créditos' };

/**
 * Lo que ya está comprometido en los próximos meses: las cuotas de tarjeta que el banco aún no factura y las
 * mensualidades de los créditos. El reparto entre propio y familiares es el de lo que falta de cada compra o crédito.
 */
export function buildCommitments(
  input: {
    plans: readonly CommitmentPlan[];
    cards: readonly CommitmentCard[];
    debts: readonly CommitmentDebt[];
    planSplit: (plan: CommitmentPlan, pending: number) => DebtSplit;
    debtSplit: (debt: CommitmentDebt) => DebtSplit;
  },
  today: string,
): CommitmentGroup[] {
  const groups = new FactGroups();
  const cards = new Map(input.cards.map((card) => [card.id, card]));
  const withoutPayment = new Map<string, string[]>();
  const endless = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, currency: string, name: string) =>
    map.set(currency, [...(map.get(currency) ?? []), name]);

  const addAll = (
    payments: readonly CommittedPayment[],
    split: DebtSplit,
    currency: string,
    item: Omit<Parameters<FactGroups['add']>[2], 'n' | 'date' | 'split'>,
  ) => {
    payments.forEach((payment, n) => {
      const common = { ...item, n, date: payment.date };
      groups.add('facts', currency, { ...common, split: splitLike(split, payment.amount) });
      if (payment.interest > 0) {
        groups.add('interest', currency, { ...common, split: splitLike(split, payment.interest) });
      }
    });
  };

  for (const plan of input.plans) {
    const card = cards.get(plan.card_id);
    const payments = installmentCommitments(plan, today);
    if (!card || payments.length === 0) continue;
    const pending =
      Math.round(payments.reduce((sum, p) => sum + p.amount - p.interest, 0) * 100) / 100;
    addAll(payments, input.planSplit(plan, pending), card.currency, {
      id: `q:${plan.id}`,
      kind: CARD_KIND,
      source: { key: card.id, label: card.name },
      name: plan.description,
      terms: planTerms(plan),
      note: planLabel(plan),
    });
  }
  for (const debt of input.debts) {
    if (debt.current_balance <= 0) continue;
    const { payments, settles } = debtCommitments(debt, today);
    if (payments.length === 0) {
      push(withoutPayment, debt.currency, debt.name);
      continue;
    }
    if (!settles) push(endless, debt.currency, debt.name);
    addAll(payments, input.debtSplit(debt), debt.currency, {
      id: `d:${debt.id}`,
      kind: DEBT_KIND,
      source: { key: debt.id, label: debt.name },
      name: debt.name,
      terms: { key: CREDIT_TERMS, label: 'Mensualidad de crédito' },
      ...(settles ? { note: `Termina en ${last(payments)!.date.slice(0, 7)}` } : {}),
    });
  }

  return groups.result(['facts', 'interest']).map(({ currency, labels, facts }) => ({
    currency,
    labels,
    facts: facts.facts,
    interest: facts.interest,
    withoutPayment: withoutPayment.get(currency) ?? [],
    endless: endless.get(currency) ?? [],
  }));
}

/** Un interés ya cobrado: el de una tarjeta o la parte de intereses de un pago de crédito. */
export interface PaidInterest {
  id: string;
  date: string;
  amount: number;
  currency: string;
  from: { type: 'card'; id: string; planId: string | null } | { type: 'debt'; id: string };
}

/** Qué parte de una compra o de un crédito se hizo para cada persona, aunque ya haya pagado. */
export interface OriginShare {
  key: string;
  name: string;
  /** De 0 a 1. */
  share: number;
}

export function shareSplit(amount: number, shares: readonly OriginShare[]): DebtSplit {
  return splitBalance(
    amount,
    shares.map(({ key, name, share }) => ({ key, name, amount: amount * share })),
  );
}

export interface ZeroRateSaving {
  id: string;
  name: string;
  card: string;
  currency: string;
  date: string;
  amount: number;
  count: number;
  /** Lo que habría costado en intereses con la tasa de la propia tarjeta. */
  saving: number;
  people: OriginShare[];
}

/**
 * Cuánto se ahorró en cada compra a tasa cero, comparada con financiarla al mismo plazo con la tasa que el usuario
 * registró en esa tarjeta. Sin esa tasa no se inventa una: la compra se cuenta en `unknown`.
 */
export function zeroRateSavings(
  plans: readonly CommitmentPlan[],
  cards: readonly CommitmentCard[],
  sharesOf: (plan: CommitmentPlan) => OriginShare[],
): { savings: ZeroRateSaving[]; unknown: number } {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const savings: ZeroRateSaving[] = [];
  let unknown = 0;
  for (const plan of plans) {
    if (plan.interest_rate_annual > 0 || plan.status === 'cancelled') continue;
    const card = byId.get(plan.card_id);
    if (!card || card.interest_rate_annual <= 0) {
      unknown += 1;
      continue;
    }
    savings.push({
      id: plan.id,
      name: plan.description,
      card: card.name,
      currency: card.currency,
      date: plan.first_billing_date,
      amount: plan.total_amount,
      count: plan.installments_count,
      saving: financedTerms(plan.total_amount, card.interest_rate_annual, plan.installments_count)
        .total_interest,
      people: sharesOf(plan),
    });
  }
  return { savings: savings.sort((a, b) => b.saving - a.saving), unknown };
}

/** Meses completos hacia atrás que se muestran, contando el actual. */
export const INTEREST_MONTHS = 12;

export interface InterestData {
  /** Intereses ya pagados, por moneda. */
  paid: Pick<CommitmentGroup, 'currency' | 'facts' | 'labels'>[];
  /** Los que faltan si todo sigue igual, por moneda. */
  upcoming: CommitmentGroup[];
  savings: ZeroRateSaving[];
  /** Compras a tasa cero de tarjetas sin tasa registrada: no se puede calcular cuánto se ahorró. */
  savingsUnknown: number;
  from: string;
  complete: boolean;
}
