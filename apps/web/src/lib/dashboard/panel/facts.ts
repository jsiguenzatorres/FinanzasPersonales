import type { Fact, FactDimension } from '@flowfinance/shared/utils';
import { MONEY_CLASS_LABELS } from '@/lib/categories/money-classes';

/** Movimientos y nombres que necesita el panel del inicio; viaja del servidor al navegador. */
export interface PanelData {
  facts: Fact[];
  labels: PanelLabels;
  /** Movimientos en otra moneda sin tasa de cambio: no se pueden sumar y se avisa cuántos son. */
  unconverted: number;
}

/** Nombre que se muestra por variable y clave. */
export type PanelLabels = Record<FactDimension, Record<string, string>>;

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
  loanLinks: { transaction_id: string | null; linked_amount: number | null }[];
}

/** Lo que cuenta como gasto. Pagar la tarjeta o mover dinero entre cuentas no lo es: la compra ya se contó. */
export const EXPENSE_KINDS = ['expense', 'cc_charge', 'fee', 'interest_paid', 'refund'] as const;

export const NONE_KEY = 'none';
export const FINANCE_KEY = 'finance';
export const INCOME_KEY = 'income';
export const PERSONAL_KEY = 'personal';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function emptyLabels(): PanelLabels {
  return {
    category: {},
    group: {},
    moneyClass: {},
    payment: {},
    merchant: {},
    space: {},
    flow: { expense: 'Gastos', income: 'Ingresos' },
    weekday: Object.fromEntries(WEEKDAYS.map((name, i) => [String(i + 1), name])),
  };
}

/**
 * Clave de un comercio: el mismo aunque cambien mayúsculas, tildes o espacios. Es un resumen numérico (cyrb53) y no el
 * nombre, porque los filtros viajan en la dirección de la página y ahí no debe quedar dónde compra el usuario.
 */
export function merchantKey(name: string): string {
  const text = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `m${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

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
 * - Lo prestado a un familiar no es gasto propio: se descuenta la parte vinculada al préstamo.
 * - Todo queda en la moneda del usuario; lo que no tiene tasa se cuenta aparte.
 */
export function buildPanelData(
  transactions: readonly TransactionRow[],
  incomes: readonly IncomeRow[],
  lookups: PanelLookups,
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
  const lent = new Map<string, number | null>();
  for (const link of lookups.loanLinks) {
    if (link.transaction_id) lent.set(link.transaction_id, link.linked_amount);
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
  const paymentOf = (cardId: string | null, accountId: string | null): string => {
    if (cardId) return named('payment', cardId, names.card.get(cardId) ?? 'Otra tarjeta');
    if (accountId)
      return named('payment', accountId, names.account.get(accountId) ?? 'Otra cuenta');
    return named('payment', NONE_KEY, 'Sin cuenta');
  };

  for (const tx of transactions) {
    let amount = tx.amount;
    if (lent.has(tx.id)) {
      amount -= lent.get(tx.id) ?? amount;
      if (amount <= 0) continue;
    }
    const base = toBase(amount, tx, lookups.currency);
    if (base === null) {
      unconverted += 1;
      continue;
    }

    const isFinance = tx.kind === 'interest_paid' || tx.kind === 'fee';
    const category = tx.category_id ? categories.get(tx.category_id) : undefined;
    const parent = category?.parent_id ? categories.get(category.parent_id) : category;
    const moneyClass = tx.money_class_override ?? category?.money_class;
    const fallback = isFinance ? FINANCE_KEY : NONE_KEY;
    const fallbackLabel = isFinance ? 'Intereses y comisiones' : 'Sin categoría';

    facts.push({
      id: `${tx.kind === 'expense' || tx.kind === 'cc_charge' ? 'e' : 'x'}:${tx.id}`,
      flow: 'expense',
      date: tx.transaction_date,
      amount: tx.kind === 'refund' ? -base : base,
      category: named('category', category?.id ?? fallback, category?.name ?? fallbackLabel),
      group: named('group', parent?.id ?? fallback, parent?.name ?? fallbackLabel),
      moneyClass: moneyClass
        ? named('moneyClass', moneyClass, MONEY_CLASS_LABELS[moneyClass] ?? moneyClass)
        : named('moneyClass', fallback, isFinance ? fallbackLabel : 'Sin clasificar'),
      payment: paymentOf(tx.card_id, tx.account_id),
      merchant: merchantOf(tx.merchant_name),
      space: tx.collab_space_id
        ? named('space', tx.collab_space_id, names.space.get(tx.collab_space_id) ?? 'Otro espacio')
        : named('space', PERSONAL_KEY, 'Personal'),
      label:
        tx.description?.trim() ||
        tx.merchant_name?.trim() ||
        category?.name ||
        (isFinance ? 'Interés o comisión' : 'Gasto'),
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
      merchant: merchantOf(income.source_name),
      space: named('space', PERSONAL_KEY, 'Personal'),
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

/** Pantalla donde se edita el movimiento, si se puede editar. */
export function factHref(fact: Fact): string | null {
  const [type, id] = fact.id.split(':');
  if (type === 'e') return `/app/gastos/${id}/editar`;
  if (type === 'i') return `/app/ingresos/${id}/editar`;
  return null;
}
