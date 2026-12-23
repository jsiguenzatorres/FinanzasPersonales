import type { DebtOption } from '@flowfinance/shared/schemas';

/**
 * Reglas puras del vínculo préstamo–crédito (sin base de datos, para poder probarlas).
 */

/** Cómo se ve un crédito en un selector: «Nombre — Acreedor (ref. 123)». */
export function debtOptionLabel(debt: Pick<DebtOption, 'name' | 'creditor' | 'reference'>): string {
  const reference = debt.reference ? ` (ref. ${debt.reference})` : '';
  return `${debt.name} — ${debt.creditor}${reference}`;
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
