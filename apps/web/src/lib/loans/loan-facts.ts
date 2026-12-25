import type { Fact, FactDimension } from '@flowfinance/shared/utils';
import { ME_KEY, NONE_KEY, emptyLabels, type PanelLabels } from '@/lib/dashboard/panel/facts';
import { TERMS_LABELS, planLabel, termsOf, type PlanTerms } from '@/lib/installments/terms';
import { textKey } from '@/lib/text-key';

/** Qué se suma de cada préstamo: lo que falta por cobrar o lo que se prestó. */
export type LoanMeasure = 'pending' | 'lent';

export interface LoanRow {
  id: string;
  person_name: string;
  balance: number;
  original_amount: number;
  currency: string;
  status: string;
  delivery_date: string;
  category: string | null;
  category_id: string | null;
  transaction_id: string | null;
  funded_by_debt_id: string | null;
  origin_card_id: string | null;
  origin_account_id: string | null;
}

export interface LoanLookups {
  /** El movimiento con el que se hizo el préstamo. */
  transactions: {
    id: string;
    card_id: string | null;
    account_id: string | null;
    category_id: string | null;
  }[];
  cards: { id: string; name: string }[];
  accounts: { id: string; name: string }[];
  debts: { id: string; name: string }[];
  /** Categorías de préstamos que el usuario definió. */
  loanCategories: ReadonlyMap<string, string>;
  /** Categorías de gastos: un préstamo sin categoría toma la de la compra. */
  categories: { id: string; name: string }[];
  plans: (PlanTerms & { transaction_id: string | null })[];
}

export interface LoanFacts {
  pending: Fact[];
  lent: Fact[];
  labels: PanelLabels;
}

/** «Crédito Consolidación», pero no «Crédito Crédito del banco». */
const creditLabel = (name: string): string =>
  /^(cr[eé]dito|pr[eé]stamo)/i.test(name) ? name : `Crédito ${name}`;

/**
 * Los préstamos de una moneda como hechos que el resumen puede agrupar por fuente, categoría, persona o forma de pago.
 * La fuente es de dónde salió el dinero: el crédito indicado, la tarjeta o cuenta de la compra, o la que se anotó.
 */
export function buildLoanFacts(
  loans: readonly LoanRow[],
  lookups: LoanLookups,
  currency: string,
): LoanFacts {
  const labels = emptyLabels();
  const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]));
  const transactions = byId(lookups.transactions);
  const cards = byId(lookups.cards);
  const accounts = byId(lookups.accounts);
  const debts = byId(lookups.debts);
  const categories = byId(lookups.categories);
  const plans = new Map(lookups.plans.map((p) => [p.transaction_id, p]));

  const named = (dimension: FactDimension, key: string, label: string): string => {
    labels[dimension][key] ??= label;
    return key;
  };
  const sourceOf = (loan: LoanRow): string => {
    const tx = loan.transaction_id ? transactions.get(loan.transaction_id) : undefined;
    if (loan.funded_by_debt_id) {
      const name = debts.get(loan.funded_by_debt_id)?.name;
      return named('payment', loan.funded_by_debt_id, name ? creditLabel(name) : 'Otro crédito');
    }
    const card = tx ? tx.card_id : loan.origin_card_id;
    if (card) return named('payment', card, cards.get(card)?.name ?? 'Otra tarjeta');
    const account = tx?.account_id ?? loan.origin_account_id;
    if (account) return named('payment', account, accounts.get(account)?.name ?? 'Otra cuenta');
    return named('payment', NONE_KEY, 'Tu dinero (sin cuenta)');
  };
  const categoryOf = (loan: LoanRow): string => {
    const tx = loan.transaction_id ? transactions.get(loan.transaction_id) : undefined;
    const name =
      (loan.category_id ? lookups.loanCategories.get(loan.category_id) : undefined) ??
      loan.category?.trim() ??
      '';
    const fromPurchase = tx?.category_id ? categories.get(tx.category_id)?.name : undefined;
    const label = name || fromPurchase;
    // Por nombre y no por id: «Comida» del préstamo y «Comida» de la compra son la misma para quien lee.
    return label
      ? named('category', textKey('c', label), label)
      : named('category', NONE_KEY, 'Sin categoría');
  };

  const facts = (rows: readonly LoanRow[], amount: (loan: LoanRow) => number): Fact[] =>
    rows
      .filter((loan) => loan.currency === currency && amount(loan) > 0)
      .map((loan) => {
        const plan = loan.transaction_id ? plans.get(loan.transaction_id) : undefined;
        const terms = termsOf(plan);
        const category = categoryOf(loan);
        const person = loan.person_name.trim() || 'Sin nombre';
        return {
          id: `l:${loan.id}`,
          flow: 'expense',
          date: loan.delivery_date,
          amount: amount(loan),
          category,
          group: named('group', category, labels.category[category]!),
          moneyClass: named('moneyClass', NONE_KEY, 'No aplica'),
          payment: sourceOf(loan),
          terms: named('terms', terms, TERMS_LABELS[terms]),
          ...(plan ? { note: planLabel(plan) } : {}),
          merchant: named('merchant', NONE_KEY, 'Sin comercio'),
          space: named('space', NONE_KEY, 'Personal'),
          person: named('person', textKey('p', person), person),
          label: person,
        };
      });

  const pending = facts(
    loans.filter((loan) => loan.status === 'active'),
    (loan) => loan.balance,
  );
  const lent = facts(loans, (loan) => loan.original_amount);
  delete labels.person[ME_KEY];
  return { pending, lent, labels };
}
