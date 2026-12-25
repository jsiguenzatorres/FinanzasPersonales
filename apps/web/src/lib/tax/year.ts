import { SV_TAX_FIRST_YEAR, svDefaultTaxYear, todayIn } from '@flowfinance/shared/utils';

/** El año pedido en la dirección, si se puede estimar; si no, el que toca mirar. */
export function taxYearFrom(asked: string | undefined, today = todayIn(null)): { year: number; currentYear: number } {
  const currentYear = Number(today.slice(0, 4));
  const year = Number(asked);
  const valid = Number.isInteger(year) && year >= SV_TAX_FIRST_YEAR && year <= currentYear;
  return { year: valid ? year : svDefaultTaxYear(today), currentYear };
}
