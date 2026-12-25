import {
  billingDate,
  installmentSchedule,
  planProgress,
  type InstallmentPlanLike,
} from './installments';

/** Un pago que ya está comprometido: una cuota de tarjeta que falta por facturar o la mensualidad de un crédito. */
export interface CommittedPayment {
  date: string;
  amount: number;
  /** La parte del pago que son intereses. */
  interest: number;
}

/** Hasta dónde se proyecta un crédito: más allá, la proyección ya no dice nada útil. */
export const MAX_COMMITMENT_MONTHS = 120;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Las cuotas de una compra que el banco todavía no factura. */
export function installmentCommitments(
  plan: InstallmentPlanLike,
  today: string,
): CommittedPayment[] {
  if (plan.status !== 'active') return [];
  const { billed } = planProgress(plan, today);
  const { rows } = installmentSchedule(
    plan.total_amount,
    plan.interest_rate_annual ?? 0,
    plan.installments_count,
    plan.installment_amount,
  );
  return rows.slice(billed).map((row) => ({
    date: billingDate(plan.first_billing_date, row.number - 1),
    amount: row.payment,
    interest: row.interest,
  }));
}

export interface DebtCommitmentInput {
  current_balance: number;
  /** Tasa anual en %, ej. 18. */
  interest_rate_annual: number;
  monthly_payment: number | null;
  next_payment_date: string | null;
}

/**
 * Las mensualidades que faltan de un crédito, si se sigue pagando lo mismo y la tasa no cambia. `settles` es falso si
 * con esa mensualidad no se termina de pagar en el plazo que se proyecta (no alcanza ni para los intereses).
 */
export function debtCommitments(
  debt: DebtCommitmentInput,
  today: string,
): { payments: CommittedPayment[]; settles: boolean } {
  const monthly = debt.monthly_payment ?? 0;
  if (monthly <= 0 || debt.current_balance <= 0) {
    return { payments: [], settles: debt.current_balance <= 0 };
  }
  // Una fecha que ya pasó (o que no se anotó) se lleva al siguiente mes que toque.
  const first = debt.next_payment_date ?? today;
  let offset = debt.next_payment_date ? 0 : 1;
  while (billingDate(first, offset) < today) offset += 1;

  const payments: CommittedPayment[] = [];
  let balance = round2(debt.current_balance);
  while (balance > 0 && payments.length < MAX_COMMITMENT_MONTHS) {
    const interest = round2(balance * (debt.interest_rate_annual / 100 / 12));
    const amount = Math.min(monthly, round2(balance + interest));
    balance = round2(balance + interest - amount);
    payments.push({
      date: billingDate(first, offset),
      amount,
      interest: Math.min(interest, amount),
    });
    offset += 1;
  }
  return { payments, settles: balance <= 0 };
}
