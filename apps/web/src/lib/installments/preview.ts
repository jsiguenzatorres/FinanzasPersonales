import {
  billingDate,
  effectiveAnnualRate,
  financedTerms,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  splitInstallments,
} from '@flowfinance/shared/utils';
import { MAX_INSTALLMENT_RATE } from '@flowfinance/shared/schemas';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Lo que se muestra antes de guardar una compra a cuotas. */
export type InstallmentPreview =
  | {
      kind: 'free';
      installment_amount: number;
      last_amount: number;
      last_date: string;
    }
  | {
      kind: 'interest';
      installment_amount: number;
      last_amount: number;
      last_date: string;
      /** La primera cuota partida en capital e interés. */
      first_capital: number;
      first_interest: number;
      total_interest: number;
      /** Capital + intereses: todo lo que se pagará. */
      total_payable: number;
      /** Tasa efectiva anual en %. */
      effective_rate: number;
    };

/**
 * Calcula la vista previa de una compra a cuotas con los datos tal como se escriben en el formulario. Devuelve null
 * mientras falte algún dato o sea inválido (monto, número de cuotas, primer corte o, con intereses, una tasa mayor a 0).
 * Con tasa 0 o sin ella son cuotas sin intereses.
 */
export function buildInstallmentPreview(input: {
  total: number;
  count: number;
  firstDate: string;
  /** Tasa anual en %; 0 o undefined = sin intereses. */
  rate?: number;
}): InstallmentPreview | null {
  const { total, count, firstDate } = input;
  const rate = input.rate ?? 0;
  const validCount =
    Number.isInteger(count) && count >= MIN_INSTALLMENTS && count <= MAX_INSTALLMENTS;
  if (!(total > 0) || !validCount || !ISO_DATE.test(firstDate)) return null;
  if (!(rate >= 0 && rate <= MAX_INSTALLMENT_RATE)) return null;

  const last_date = billingDate(firstDate, count - 1);
  if (rate === 0) {
    const split = splitInstallments(total, count);
    return { kind: 'free', ...split, last_date };
  }

  const terms = financedTerms(total, rate, count);
  const first = terms.rows[0]!;
  return {
    kind: 'interest',
    installment_amount: terms.installment_amount,
    last_amount: terms.last_amount,
    last_date,
    first_capital: first.capital,
    first_interest: first.interest,
    total_interest: terms.total_interest,
    total_payable: terms.total_payable,
    effective_rate: effectiveAnnualRate(rate),
  };
}
