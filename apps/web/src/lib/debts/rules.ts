import type { DebtOption } from '@flowfinance/shared/schemas';

/**
 * Reglas puras del vínculo préstamo–crédito (sin base de datos, para poder probarlas).
 */

/** Cómo se ve un crédito en un selector: «Nombre — Acreedor (ref. 123)». */
export function debtOptionLabel(debt: Pick<DebtOption, 'name' | 'creditor' | 'reference'>): string {
  const reference = debt.reference ? ` (ref. ${debt.reference})` : '';
  return `${debt.name} — ${debt.creditor}${reference}`;
}

/** Pone primero el orden elegido y, detrás, las demás deudas en el suyo, sin repetir ninguna. */
export function mergeOrder(first: readonly string[], rest: readonly string[]): string[] {
  return [...new Set([...first, ...rest])];
}

interface FundedLoan {
  balance: number;
  currency: string;
  status: string;
}

/**
 * Lo que falta por cobrar de los préstamos que se financiaron con un crédito, por moneda. Solo cuentan los
 * préstamos activos; no se mezclan monedas distintas.
 */
export function pendingByCurrency(loans: FundedLoan[]): { currency: string; amount: number }[] {
  const totals = new Map<string, number>();
  for (const loan of loans) {
    if (loan.status !== 'active') continue;
    totals.set(loan.currency, (totals.get(loan.currency) ?? 0) + loan.balance);
  }
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Un préstamo familiar tal como se ofrece para vincularlo a un crédito desde la pantalla de la deuda. */
export interface LinkableLoan {
  id: string;
  person_name: string;
  balance: number;
  original_amount: number;
  currency: string;
  status: string;
  funded_by_debt_id: string | null;
}

/**
 * Los préstamos que se pueden vincular a un crédito: activos y que todavía no se financiaron con él. Primero los que
 * no tienen crédito y luego los que hoy usan otro (al vincularlos pasan a este), cada grupo por nombre. No modifica
 * la lista recibida.
 */
export function linkableLoans<T extends LinkableLoan>(loans: T[], debtId: string): T[] {
  return loans
    .filter((l) => l.status === 'active' && l.funded_by_debt_id !== debtId)
    .sort((a, b) => {
      const aLinked = a.funded_by_debt_id !== null;
      const bLinked = b.funded_by_debt_id !== null;
      if (aLinked !== bLinked) return aLinked ? 1 : -1;
      return a.person_name.localeCompare(b.person_name, 'es', { sensitivity: 'base' });
    });
}
