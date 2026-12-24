import { billingDate, planProgress, type InstallmentPlanLike } from './installments';

/**
 * Reparto de lo que se debe entre lo PROPIO y lo adquirido PARA FAMILIARES O AMIGOS. Es puro y suma en centavos
 * enteros: propio + familiares siempre es igual al total.
 *
 * Regla (docs/modules/mod-16-deudas-propias.md §5): de una deuda es «de familiares» lo que la persona todavía le debe
 * al usuario, sin pasar de lo que sigue pendiente de esa compra o de ese crédito. Lo demás es propio.
 */

export const DEBT_SCOPES = ['all', 'own', 'family'] as const;
export type DebtScope = (typeof DEBT_SCOPES)[number];

/** Lo que le toca a una persona dentro de una deuda. */
export interface PersonShare {
  key: string;
  name: string;
  amount: number;
}

export interface DebtSplit {
  total: number;
  own: number;
  family: number;
  /** De mayor a menor; suma `family`. */
  people: PersonShare[];
}

const cents = (n: number): number => Math.round(n * 100);
const fromCents = (n: number): number => n / 100;

/** Reparte `total` centavos según los pesos, sin perder ni inventar ninguno (restos mayores primero). */
function apportion(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((a, b) => a + b, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    parts[index]! += 1;
    left -= 1;
  }
  return parts;
}

/**
 * Divide un saldo entre lo propio y lo que corresponde a cada persona. Las partes de una misma persona se suman, y si
 * entre todas pasan del saldo se reducen en proporción.
 */
export function splitBalance(balance: number, claims: readonly PersonShare[]): DebtSplit {
  const total = cents(balance);
  const byPerson = new Map<string, { name: string; amount: number }>();
  for (const claim of claims) {
    const amount = cents(claim.amount);
    if (amount <= 0) continue;
    const current = byPerson.get(claim.key);
    if (current) current.amount += amount;
    else byPerson.set(claim.key, { name: claim.name, amount });
  }
  const entries = [...byPerson];
  const claimed = entries.reduce((sum, [, p]) => sum + p.amount, 0);
  const family = Math.min(claimed, Math.max(0, total));
  const amounts =
    family === claimed
      ? entries.map(([, p]) => p.amount)
      : apportion(
          family,
          entries.map(([, p]) => p.amount),
        );
  return {
    total: fromCents(total),
    own: fromCents(total - family),
    family: fromCents(family),
    people: entries
      .map(([key, p], i) => ({ key, name: p.name, amount: fromCents(amounts[i]!) }))
      .filter((p) => p.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es')),
  };
}

/** Un préstamo familiar que se hizo con dinero de un crédito. */
export interface FundedLoanClaim {
  key: string;
  name: string;
  /** Lo que la persona todavía debe. */
  owed: number;
  /** Lo que se le prestó. */
  original: number;
}

/**
 * Reparto de un crédito (préstamo personal, hipoteca…) según los préstamos que se financiaron con él. Cada préstamo
 * responde por su proporción del crédito: si se pidieron 1,000 y 400 eran para un familiar, lo suyo es el 40 % de lo
 * que falte por pagar, y nunca más de lo que esa persona todavía debe.
 */
export function splitDebt(
  balance: number,
  originalAmount: number,
  loans: readonly FundedLoanClaim[],
): DebtSplit {
  return splitBalance(
    balance,
    loans.map((loan) => {
      const share = originalAmount > 0 ? Math.min(1, loan.original / originalAmount) : 1;
      return { key: loan.key, name: loan.name, amount: Math.min(loan.owed, balance * share) };
    }),
  );
}

/** Un cargo de una tarjeta de crédito: compra, avance de efectivo, comisión o interés. */
export interface CardCharge {
  id: string;
  date: string;
  /** Desempate entre cargos del mismo día (por ejemplo, cuándo se registró). */
  order?: string;
  amount: number;
  /** Si se pagó en cuotas y el plan no está cancelado. */
  plan?: InstallmentPlanLike;
}

export interface OutstandingCharge {
  /** Ya facturado (o sin cuotas) y todavía sin pagar. */
  billed: number;
  /** Capital de las cuotas que el banco aún no factura. */
  pending: number;
}

/**
 * Qué parte de cada cargo sigue sin pagarse, a una fecha. El banco no lo dice por compra, así que se deduce: las cuotas
 * por facturar siguen pendientes con seguridad, y del resto del saldo se entiende que los pagos cubrieron primero lo
 * más antiguo. Un cargo en cuotas cuenta en la fecha del corte de cada cuota. Lo que sobre del saldo es deuda anterior
 * a los cargos recibidos.
 */
export function outstandingCharges(
  balance: number,
  charges: readonly CardCharge[],
  asOf: string,
): Map<string, OutstandingCharge> {
  let left = Math.max(0, cents(balance));
  const result = new Map<string, { billed: number; pending: number }>();
  const entries: { id: string; date: string; order: string; amount: number }[] = [];

  const newestFirst = [...charges].sort((a, b) =>
    compareNewest({ date: a.date, order: a.order ?? '' }, { date: b.date, order: b.order ?? '' }),
  );
  for (const charge of newestFirst) {
    const slot = { billed: 0, pending: 0 };
    result.set(charge.id, slot);
    if (!charge.plan) {
      entries.push({
        id: charge.id,
        date: charge.date,
        order: charge.order ?? '',
        amount: cents(charge.amount),
      });
      continue;
    }
    const { billed, pending_amount } = planProgress(charge.plan, asOf);
    slot.pending = Math.min(left, cents(pending_amount));
    left -= slot.pending;
    let before = cents(charge.plan.total_amount);
    for (let i = 0; i < billed; i++) {
      const date = billingDate(charge.plan.first_billing_date, i);
      const after = cents(planProgress(charge.plan, date).pending_amount);
      entries.push({ id: charge.id, date, order: '', amount: before - after });
      before = after;
    }
  }

  for (const entry of entries.sort(compareNewest)) {
    if (left <= 0) break;
    const taken = Math.min(left, entry.amount);
    result.get(entry.id)!.billed += taken;
    left -= taken;
  }
  return new Map(
    [...result].map(([id, o]) => [
      id,
      { billed: fromCents(o.billed), pending: fromCents(o.pending) },
    ]),
  );
}

function compareNewest(
  a: { date: string; order: string },
  b: { date: string; order: string },
): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.order < b.order ? 1 : a.order > b.order ? -1 : 0;
}

/** Un préstamo familiar hecho con una compra (o un avance) de una tarjeta de crédito. */
export interface CardLoanClaim {
  key: string;
  name: string;
  /** Lo que la persona todavía debe. */
  owed: number;
  /** El cargo de la tarjeta con el que se hizo. */
  chargeId: string;
  /** Qué parte del cargo es de esa persona, de 0 a 1. */
  share: number;
}

/** Reparto del saldo completo de una tarjeta. */
export function splitCardBalance(
  balance: number,
  charges: readonly CardCharge[],
  loans: readonly CardLoanClaim[],
  asOf: string,
): DebtSplit {
  const outstanding = outstandingCharges(balance, charges, asOf);
  return splitBalance(
    balance,
    loans.map((loan) => {
      const charge = outstanding.get(loan.chargeId);
      const exposure = charge ? (charge.billed + charge.pending) * loan.share : 0;
      return { key: loan.key, name: loan.name, amount: Math.min(loan.owed, exposure) };
    }),
  );
}

/**
 * Reparto de lo que la tarjeta cobra en su próximo pago (`due`). Lo que la persona debe se atribuye primero a las
 * cuotas que aún no se facturan: si ya abonó algo, abonó las cuotas más antiguas.
 */
export function splitCardDue(
  due: number,
  balance: number,
  charges: readonly CardCharge[],
  loans: readonly CardLoanClaim[],
  asOf: string,
): DebtSplit {
  const outstanding = outstandingCharges(balance, charges, asOf);
  return splitBalance(
    due,
    loans.map((loan) => {
      const charge = outstanding.get(loan.chargeId);
      const billed = (charge?.billed ?? 0) * loan.share;
      const owedNow = loan.owed - (charge?.pending ?? 0) * loan.share;
      return { key: loan.key, name: loan.name, amount: Math.max(0, Math.min(owedNow, billed)) };
    }),
  );
}

/** Aplica la misma proporción a otro monto: la cuota mensual de un crédito, por ejemplo. */
export function splitLike(split: DebtSplit, amount: number): DebtSplit {
  if (split.total <= 0 || split.family <= 0) return splitBalance(amount, []);
  return splitBalance(
    amount,
    split.people.map((p) => ({ ...p, amount: (amount * p.amount) / split.total })),
  );
}

/** Suma repartos de la misma moneda. */
export function sumSplits(splits: readonly DebtSplit[]): DebtSplit {
  const total = splits.reduce((sum, s) => sum + cents(s.total), 0);
  return splitBalance(
    fromCents(total),
    splits.flatMap((s) => s.people),
  );
}

/** De quién es una deuda: propia, de familiares o una parte de cada uno. */
export function ownershipOf(split: DebtSplit): 'own' | 'family' | 'mixed' {
  if (split.family <= 0) return 'own';
  return split.own <= 0 ? 'family' : 'mixed';
}

/** El monto que corresponde a lo que se está viendo. */
export function scopedAmount(split: DebtSplit, scope: DebtScope): number {
  return scope === 'own' ? split.own : scope === 'family' ? split.family : split.total;
}
