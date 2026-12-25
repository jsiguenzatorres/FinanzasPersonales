import type { Database } from '@flowfinance/shared/types';
import type { TaxFields } from './annual';

/**
 * Lo que el usuario corrige en la estimación de un año: montos escritos a mano y tipos de ingreso que marcó o desmarcó.
 * Se guarda en `tax_records`, una fila por corrección, con `fiscal_period = 'ajuste'` para no confundirlas con
 * comprobantes. Lo que no se corrige no se guarda: sigue saliendo de los registros.
 */
export interface TaxAdjustments {
  amounts: Partial<TaxFields>;
  /** Clave del grupo de ingresos → si cuenta. */
  included: Record<string, boolean>;
}

type TaxRecord = Database['public']['Tables']['tax_records'];
export type AdjustmentRow = Pick<TaxRecord['Row'], 'type' | 'deduction_category' | 'amount' | 'is_validated'>;

export const ADJUSTMENT_PERIOD = 'ajuste';

const RECORD_TYPE: Record<keyof TaxFields, TaxRecord['Row']['type']> = {
  withheld: 'isr_withheld',
  exempt: 'income_declaration',
  costs: 'deductible_expense',
  medical: 'deductible_expense',
  education: 'deductible_expense',
};
/** Distingue un tipo de ingreso marcado de un monto corregido. */
const INCOME_PREFIX = 'ingreso:';

export function adjustmentRows(userId: string, year: number, { amounts, included }: TaxAdjustments): TaxRecord['Insert'][] {
  const base = { user_id: userId, fiscal_year: year, fiscal_period: ADJUSTMENT_PERIOD, currency: 'USD' };
  return [
    ...(Object.keys(RECORD_TYPE) as (keyof TaxFields)[]).flatMap((field) => {
      const amount = amounts[field];
      return amount === undefined ? [] : [{ ...base, type: RECORD_TYPE[field], deduction_category: field, amount }];
    }),
    ...Object.entries(included).map(([key, counts]) => ({
      ...base,
      type: 'income_declaration' as const,
      deduction_category: INCOME_PREFIX + key,
      amount: 0,
      is_validated: counts,
    })),
  ];
}

export function readAdjustments(rows: readonly AdjustmentRow[]): TaxAdjustments {
  const result: TaxAdjustments = { amounts: {}, included: {} };
  for (const row of rows) {
    const category = row.deduction_category ?? '';
    if (category.startsWith(INCOME_PREFIX)) result.included[category.slice(INCOME_PREFIX.length)] = row.is_validated;
    else if (category in RECORD_TYPE) result.amounts[category as keyof TaxFields] = row.amount;
  }
  return result;
}
