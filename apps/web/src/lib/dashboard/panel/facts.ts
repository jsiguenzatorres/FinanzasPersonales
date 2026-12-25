import {
  OTHER_KEY,
  periodShortLabel,
  type Fact,
  type FactDimension,
  type PivotDimension,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { MONEY_CLASS_LABELS } from '@/lib/categories/money-classes';
import { TERMS_LABELS, planLabel, termsOf, type PlanTerms } from '@/lib/installments/terms';
import { textKey } from '@/lib/text-key';

/** Movimientos y nombres que necesita el panel del inicio; viaja del servidor al navegador. */
export interface PanelData {
  facts: Fact[];
  labels: PanelLabels;
  /** Movimientos en otra moneda sin tasa de cambio: no se pueden sumar y se avisa cuántos son. */
  unconverted: number;
}

/** Nombre que se muestra por variable y clave. */
export type PanelLabels = Record<FactDimension, Record<string, string>>;

/** Cómo se lee un grupo del resumen: su nombre, o el período si se agrupó por tiempo. */
export function memberLabel(
  key: string,
  dimension: PivotDimension,
  labels: PanelLabels,
  grain: TimeGrain,
): string {
  if (key === OTHER_KEY) return 'Otros';
  if (dimension === 'time') return periodShortLabel(key, grain);
  return labels[dimension][key] ?? key;
}

export interface TransactionRow {
  id: string;
  kind: string;
  amount: number;
  currency: string;
  fx_rate: number | null;
  transaction_date: string;
  category_id: string | null;
  account_id: string | null;
  card_id: string | null;
  collab_space_id: string | null;
  merchant_name: string | null;
  description: string | null;
  money_class_override: string | null;
}

export interface IncomeRow {
  id: string;
  net_amount: number;
  currency: string;
  fx_rate: number | null;
  income_date: string;
  account_id: string | null;
  income_type_id: string | null;
  source_name: string | null;
}

export interface PanelLookups {
  currency: string;
  categories: { id: string; name: string; parent_id: string | null; money_class: string }[];
  incomeTypes: { id: string; label: string }[];
  accounts: { id: string; name: string }[];
  cards: { id: string; card_name: string }[];
  spaces: { id: string; name: string }[];
  /** Movimientos que son (en todo o en parte) dinero prestado; monto nulo = todo el movimiento. */
  loanLinks: {
    id: string;
    person_name: string;
    transaction_id: string | null;
    linked_amount: number | null;
  }[];
  /** Compras a cuotas que no se han cancelado. */
  plans: (PlanTerms & { transaction_id: string | null })[];
}

/** Abono de un familiar a lo que se le prestó. */
export interface RepaymentRow {
  id: string;
  loan_id: string;
  amount: number;
  paid_at: string;
  destination_account_id: string | null;
  family_loans: { person_name: string; currency: string } | null;
}

/** Lo que cuenta como gasto. Pagar la tarjeta o mover dinero entre cuentas no lo es: la compra ya se contó. */
export const EXPENSE_KINDS = ['expense', 'cc_charge', 'fee', 'interest_paid', 'refund'] as const;

/** Movimientos que solo entran al panel si están vinculados a un préstamo familiar. */
export const LENDING_KINDS = ['cc_cash_advance', 'transfer_out'] as const;

export const NONE_KEY = 'none';
export const FINANCE_KEY = 'finance';
export const INCOME_KEY = 'income';
export const PERSONAL_KEY = 'personal';
export const ME_KEY = 'me';
export const LOAN_KEY = 'loan';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function emptyLabels(): PanelLabels {
  return {
    category: {},
    group: {},
    moneyClass: {},
    payment: {},
    terms: {},
    merchant: {},
    space: {},
    person: { [ME_KEY]: 'Propio' },
    flow: { expense: 'Gastos', income: 'Ingresos' },
    weekday: Object.fromEntries(WEEKDAYS.map((name, i) => [String(i + 1), name])),
  };
}

/**
 * Clave de un comercio: el mismo aunque cambien mayúsculas, tildes o espacios.
 */
export const merchantKey = (name: string): string => textKey('m', name);

/** Monto en la moneda del usuario; null si está en otra y no hay tasa. */
function toBase(
  amount: number,
  row: { currency: string; fx_rate: number | null },
  base: string,
): number | null {
  if (row.currency === base) return amount;
  if (row.fx_rate === null) return null;
  return Math.round(amount * row.fx_rate * 100) / 100;
}

/**
 * Convierte movimientos e ingresos en los hechos que suma el panel. Reglas:
 * - Gasto = compras (en efectivo, débito o tarjeta de crédito), intereses y comisiones; un reembolso resta.
 * - Lo prestado a un familiar no es gasto propio: esa parte va en un hecho aparte, a nombre de la persona, y sus abonos
 *   entran como ingreso de esa misma persona. El panel muestra por defecto solo lo propio.
 * - Todo queda en la moneda del usuario; lo que no tiene tasa se cuenta aparte.
 */
export function buildPanelData(
  transactions: readonly TransactionRow[],
  incomes: readonly IncomeRow[],
  lookups: PanelLookups,
  repayments: readonly RepaymentRow[] = [],
): PanelData {
  const labels = emptyLabels();
  const facts: Fact[] = [];
  let unconverted = 0;

  const categories = new Map(lookups.categories.map((c) => [c.id, c]));
  const names = {
    account: new Map(lookups.accounts.map((a) => [a.id, a.name])),
    card: new Map(lookups.cards.map((c) => [c.id, c.card_name])),
    space: new Map(lookups.spaces.map((s) => [s.id, s.name])),
    incomeType: new Map(lookups.incomeTypes.map((t) => [t.id, t.label])),
  };
  const plans = new Map(lookups.plans.map((p) => [p.transaction_id, p]));
  // Una compra puede repartirse entre varias personas.
  const lent = new Map<string, PanelLookups['loanLinks']>();
  for (const link of lookups.loanLinks) {
    if (!link.transaction_id) continue;
    const links = lent.get(link.transaction_id);
    if (links) links.push(link);
    else lent.set(link.transaction_id, [link]);
  }

  /** Registra el nombre de una clave la primera vez que aparece y devuelve la clave. */
  const named = (dimension: FactDimension, key: string, label: string): string => {
    labels[dimension][key] ??= label;
    return key;
  };
  const merchantOf = (name: string | null): string => {
    const clean = name?.trim();
    return clean
      ? named('merchant', merchantKey(clean), clean)
      : named('merchant', NONE_KEY, 'Sin comercio');
  };
  const personOf = (name: string): string =>
    named('person', textKey('p', name), name.trim() || 'Sin nombre');
  const paymentOf = (cardId: string | null, accountId: string | null): string => {
    if (cardId) return named('payment', cardId, names.card.get(cardId) ?? 'Otra tarjeta');
    if (accountId)
      return named('payment', accountId, names.account.get(accountId) ?? 'Otra cuenta');
    return named('payment', NONE_KEY, 'Sin cuenta');
  };

  for (const tx of transactions) {
    const links = lent.get(tx.id) ?? [];
    if (links.length === 0 && LENDING_KINDS.some((kind) => kind === tx.kind)) continue;
    if (toBase(tx.amount, tx, lookups.currency) === null) {
      unconverted += 1;
      continue;
    }

    const isFinance = tx.kind === 'interest_paid' || tx.kind === 'fee';
    const category = tx.category_id ? categories.get(tx.category_id) : undefined;
    const parent = category?.parent_id ? categories.get(category.parent_id) : category;
    const moneyClass = tx.money_class_override ?? category?.money_class;
    const fallback = isFinance ? FINANCE_KEY : NONE_KEY;
    const fallbackLabel = isFinance ? 'Intereses y comisiones' : 'Sin categoría';

    const plan = plans.get(tx.id);
    const terms = termsOf(plan);

    const shared = {
      flow: 'expense' as const,
      date: tx.transaction_date,
      category: named('category', category?.id ?? fallback, category?.name ?? fallbackLabel),
      group: named('group', parent?.id ?? fallback, parent?.name ?? fallbackLabel),
      moneyClass: moneyClass
        ? named('moneyClass', moneyClass, MONEY_CLASS_LABELS[moneyClass] ?? moneyClass)
        : named('moneyClass', fallback, isFinance ? fallbackLabel : 'Sin clasificar'),
      payment: paymentOf(tx.card_id, tx.account_id),
      terms: named('terms', terms, TERMS_LABELS[terms]),
      ...(plan ? { note: planLabel(plan) } : {}),
      merchant: merchantOf(tx.merchant_name),
      space: tx.collab_space_id
        ? named('space', tx.collab_space_id, names.space.get(tx.collab_space_id) ?? 'Otro espacio')
        : named('space', PERSONAL_KEY, 'Personal'),
      label:
        tx.description?.trim() ||
        tx.merchant_name?.trim() ||
        category?.name ||
        (isFinance ? 'Interés o comisión' : 'Gasto'),
    };
    let own = tx.amount;
    for (const link of links) {
      const amount = Math.min(own, link.linked_amount ?? own);
      own = Math.round((own - amount) * 100) / 100;
      if (amount <= 0) continue;
      facts.push({
        ...shared,
        id: `l:${link.id}`,
        amount: toBase(amount, tx, lookups.currency)!,
        person: personOf(link.person_name),
        ...(category
          ? {}
          : {
              category: named('category', LOAN_KEY, 'Préstamos a familiares'),
              group: named('group', LOAN_KEY, 'Préstamos a familiares'),
            }),
      });
    }
    if (own <= 0) continue;
    const base = toBase(own, tx, lookups.currency)!;
    facts.push({
      ...shared,
      id: `${tx.kind === 'expense' || tx.kind === 'cc_charge' ? 'e' : 'x'}:${tx.id}`,
      amount: tx.kind === 'refund' ? -base : base,
      person: ME_KEY,
    });
  }

  for (const repayment of repayments) {
    const loan = repayment.family_loans;
    if (!loan) continue;
    // Los abonos no guardan tasa de cambio: solo se suman los que están en la moneda del usuario.
    if (loan.currency !== lookups.currency) {
      unconverted += 1;
      continue;
    }
    facts.push({
      id: `r:${repayment.loan_id}:${repayment.id}`,
      flow: 'income',
      date: repayment.paid_at.slice(0, 10),
      amount: repayment.amount,
      category: named('category', 'repayment', 'Abonos de familiares'),
      group: named('group', 'repayment', 'Abonos de familiares'),
      moneyClass: named('moneyClass', INCOME_KEY, 'Ingresos'),
      payment: paymentOf(null, repayment.destination_account_id),
      terms: named('terms', INCOME_KEY, 'Ingresos'),
      merchant: named('merchant', NONE_KEY, 'Sin comercio'),
      space: named('space', PERSONAL_KEY, 'Personal'),
      person: personOf(loan.person_name),
      label: `Abono de ${loan.person_name.trim()}`,
    });
  }

  for (const income of incomes) {
    const base = toBase(income.net_amount, income, lookups.currency);
    if (base === null) {
      unconverted += 1;
      continue;
    }
    const typeLabel = income.income_type_id
      ? (names.incomeType.get(income.income_type_id) ?? 'Otro ingreso')
      : 'Otro ingreso';
    facts.push({
      id: `i:${income.id}`,
      flow: 'income',
      date: income.income_date,
      amount: base,
      category: named('category', income.income_type_id ?? INCOME_KEY, typeLabel),
      group: named('group', INCOME_KEY, 'Ingresos'),
      moneyClass: named('moneyClass', INCOME_KEY, 'Ingresos'),
      payment: paymentOf(null, income.account_id),
      terms: named('terms', INCOME_KEY, 'Ingresos'),
      merchant: merchantOf(income.source_name),
      space: named('space', PERSONAL_KEY, 'Personal'),
      person: ME_KEY,
      label: income.source_name?.trim() || typeLabel,
    });
  }

  return { facts, labels, unconverted };
}

/** Une dos cargas (la inicial y los años anteriores que se piden al navegar) sin repetir movimientos. */
export function mergePanelData(a: PanelData, b: PanelData): PanelData {
  const seen = new Set(a.facts.map((f) => f.id));
  const labels = emptyLabels();
  for (const dimension of Object.keys(labels) as FactDimension[]) {
    labels[dimension] = { ...b.labels[dimension], ...a.labels[dimension] };
  }
  return {
    facts: [...a.facts, ...b.facts.filter((f) => !seen.has(f.id))],
    labels,
    unconverted: a.unconverted + b.unconverted,
  };
}

/** Aviso de lo que quedó fuera de las sumas; vacío si no falta nada. */
export function unconvertedNotes(count: number): string[] {
  if (count === 0) return [];
  return [
    count === 1
      ? 'Hay 1 movimiento en otra moneda sin tasa de cambio y no está sumado.'
      : `Hay ${count} movimientos en otra moneda sin tasa de cambio y no están sumados.`,
  ];
}

/** Pantalla donde se edita el movimiento, si se puede editar. */
export function factHref(fact: Fact): string | null {
  const [type, id] = fact.id.split(':');
  if (type === 'e') return `/app/gastos/${id}/editar`;
  if (type === 'i') return `/app/ingresos/${id}/editar`;
  if (type === 'l' || type === 'r') return `/app/prestamos/${id}`;
  if (type === 'd') return `/app/deudas/${id}`;
  if (type === 'q') return `/app/tarjetas/planes/${id}/editar`;
  return null;
}
