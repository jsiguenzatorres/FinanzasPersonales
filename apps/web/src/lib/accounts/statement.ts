/** Conciliar una cuenta con el estado de cuenta del banco. Cálculo puro; los montos se comparan en centavos. */
import { daysBetween } from '@flowfinance/shared/utils';

/** Cuántos días puede tardar el banco en registrar un movimiento, o adelantarlo. */
export const MATCH_DAYS = 3;

export interface LedgerRow {
  id: string;
  date: string;
  label: string;
  /** Lo que movió el saldo de la cuenta: positivo entra, negativo sale. */
  delta: number;
}

const cents = (amount: number) => Math.round(amount * 100);

/** El saldo que tenía la app al cerrar `to`: el de hoy sin lo fechado después. */
export function balanceAt(balanceNow: number, later: readonly { delta: number }[]): number {
  return later.reduce((sum, row) => sum - cents(row.delta), cents(balanceNow)) / 100;
}

/**
 * Lo que debería decir el banco si solo le faltan los movimientos sin marcar: el saldo de la app sin ellos. La
 * diferencia con lo que de verdad dice es lo que falta por explicar.
 */
export function compareStatement(
  appBalance: number,
  candidates: readonly LedgerRow[],
  ticked: ReadonlySet<string>,
  bankBalance: number,
): { expected: number; difference: number } {
  const expected = candidates.reduce(
    (sum, row) => (ticked.has(row.id) ? sum : sum - cents(row.delta)),
    cents(appBalance),
  );
  return { expected: expected / 100, difference: (cents(bankBalance) - expected) / 100 };
}

export interface BankRow {
  index: number;
  date: string;
  description: string;
  amount: number;
  direction: 'in' | 'out';
}

/**
 * Empareja cada renglón del banco con un movimiento del mismo monto y sentido y la fecha más cercana. Cada
 * movimiento se usa una sola vez; primero se toman los de fecha exacta.
 */
export function matchStatement(
  bank: readonly BankRow[],
  candidates: readonly LedgerRow[],
): { matched: Set<string>; missing: BankRow[] } {
  const matched = new Set<string>();
  const found = new Set<number>();
  for (let gap = 0; gap <= MATCH_DAYS; gap++) {
    for (const row of bank) {
      if (found.has(row.index)) continue;
      const delta = cents(row.direction === 'in' ? row.amount : -row.amount);
      const match = candidates.find(
        (c) =>
          !matched.has(c.id) &&
          cents(c.delta) === delta &&
          Math.abs(daysBetween(c.date, row.date)) === gap,
      );
      if (match) {
        matched.add(match.id);
        found.add(row.index);
      }
    }
  }
  return { matched, missing: bank.filter((row) => !found.has(row.index)) };
}
