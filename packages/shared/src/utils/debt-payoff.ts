export type PayoffStrategy = 'avalanche' | 'snowball';

export interface DebtPayoffInput {
  id: string;
  current_balance: number;
  /** Tasa anual en porcentaje, ej. 18 para 18%. */
  interest_rate_annual: number;
  monthly_payment: number;
}

/** Lo que pasa con una deuda en un mes del plan. */
export interface DebtPayoffLine {
  id: string;
  interest: number;
  payment: number;
  /** Saldo al terminar el mes. */
  balance: number;
}

export interface DebtPayoffMonth {
  /** 1 es el primer mes del plan. */
  month: number;
  /** Solo las deudas que tenían saldo al empezar el mes, en el orden de ataque. */
  lines: DebtPayoffLine[];
}

export interface DebtPayoffResult {
  /** Orden de ataque calculado — ids en el orden que se les destina el extra. */
  order: string[];
  /**
   * null si las deudas nunca se pagan con el extra dado (los pagos mínimos no
   * cubren ni el interés de alguna deuda) — caso degenerado real, hay que
   * decírselo al usuario en vez de simular un número sin sentido.
   */
  months_to_freedom: number | null;
  total_interest_paid: number;
  payoff_month_by_debt: Record<string, number>;
  /** El plan mes a mes, hasta saldar todo. */
  schedule: DebtPayoffMonth[];
}

const MAX_MONTHS = 600;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Simula mes a mes el pago de un conjunto de deudas bajo una estrategia —
 * bola de nieve (saldo más pequeño primero) o avalancha (tasa más alta
 * primero). Cada mes se destina la misma cantidad: todos los pagos mínimos más
 * el extra. Lo que ya no hace falta para una deuda saldada pasa a la siguiente
 * del orden, ese mismo mes. Ver docs/modules/mod-16-deudas-propias.md §3.
 */
export function simulateDebtPayoff(
  debts: DebtPayoffInput[],
  extraMonthly: number,
  strategy: PayoffStrategy,
): DebtPayoffResult {
  const sorted = [...debts].sort((a, b) =>
    strategy === 'avalanche'
      ? b.interest_rate_annual - a.interest_rate_annual
      : a.current_balance - b.current_balance,
  );
  const budget = round2(sorted.reduce((sum, d) => sum + d.monthly_payment, extraMonthly));
  const balances = new Map(sorted.map((d) => [d.id, d.current_balance]));
  const payoffMonth: Record<string, number> = {};
  const schedule: DebtPayoffMonth[] = [];
  let totalInterest = 0;

  const result = (months: number | null): DebtPayoffResult => ({
    order: sorted.map((d) => d.id),
    months_to_freedom: months,
    total_interest_paid: totalInterest,
    payoff_month_by_debt: payoffMonth,
    schedule,
  });

  for (let month = 1; month <= MAX_MONTHS; month += 1) {
    const active = sorted.filter((d) => balances.get(d.id)! > 0);
    if (active.length === 0) return result(month - 1);

    let available = budget;
    const lines = active.map((debt): DebtPayoffLine => {
      const before = balances.get(debt.id)!;
      const interest = round2(before * (debt.interest_rate_annual / 100 / 12));
      const payment = Math.min(debt.monthly_payment, round2(before + interest));
      totalInterest = round2(totalInterest + interest);
      available = round2(available - payment);
      return { id: debt.id, interest, payment, balance: round2(before + interest - payment) };
    });

    // Lo que sobra tras los mínimos va a la primera deuda con saldo, y de ahí a la siguiente.
    for (const line of lines) {
      const more = Math.min(available, line.balance);
      if (more <= 0) continue;
      line.payment = round2(line.payment + more);
      line.balance = round2(line.balance - more);
      available = round2(available - more);
    }

    for (const line of lines) {
      balances.set(line.id, line.balance);
      if (line.balance <= 0) payoffMonth[line.id] = month;
    }
    schedule.push({ month, lines });

    // Caso degenerado: si nadie bajó de saldo en todo un año, los mínimos no
    // cubren ni el interés — no tiene sentido seguir simulando 50 años.
    if (month === 12 && sorted.every((d) => balances.get(d.id)! >= d.current_balance)) {
      return result(null);
    }
  }

  return result([...balances.values()].every((balance) => balance <= 0) ? MAX_MONTHS : null);
}
