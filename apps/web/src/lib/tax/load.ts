import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { readDeductions } from '@/lib/income/deductions';
import { readAllPages } from '@/lib/read-all-pages';
import { ADJUSTMENT_PERIOD, readAdjustments, type TaxAdjustments } from './adjustments';
import {
  groupIncome,
  personalSpending,
  type IncomeGroup,
  type TaxExpenseRow,
  type TaxIncomeRow,
} from './annual';

export interface TaxYearData {
  groups: IncomeGroup[];
  medical: number;
  education: number;
  /** Ingresos en otra moneda, que la estimación no cuenta. */
  otherCurrencies: number;
  adjustments: TaxAdjustments;
}

/** Lo registrado en un año que sirve para estimar la renta: ingresos ya cobrados y gastos médicos y de colegiatura. */
export async function loadTaxYear(
  supabase: SupabaseClient<Database>,
  userId: string,
  year: number,
  typeName: (type: string) => string,
): Promise<TaxYearData> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [incomes, expenses, categories, types, saved, loans] = await Promise.all([
    readAllPages<Omit<TaxIncomeRow, 'deductions'> & { deductions: unknown }>((a, b) =>
      supabase
        .from('income_entries')
        .select('gross_amount, net_amount, currency, income_date, type, income_type_id, source_name, deductions')
        .eq('user_id', userId)
        .eq('is_collected', true)
        .is('deleted_at', null)
        .gte('income_date', from)
        .lte('income_date', to)
        .order('income_date')
        .order('id')
        .range(a, b),
    ),
    readAllPages<TaxExpenseRow>((a, b) =>
      supabase
        .from('transactions')
        .select('id, kind, amount, currency, category_id')
        .eq('user_id', userId)
        .in('kind', ['expense', 'cc_charge', 'refund'])
        .not('category_id', 'is', null)
        .neq('status', 'void')
        .is('deleted_at', null)
        .gte('transaction_date', from)
        .lte('transaction_date', to)
        .order('id')
        .range(a, b),
    ),
    supabase.from('categories').select('id, name').eq('is_system', true),
    supabase.from('catalog_items').select('id, label').eq('kind', 'income_type'),
    supabase
      .from('tax_records')
      .select('type, deduction_category, amount, is_validated')
      .eq('user_id', userId)
      .eq('fiscal_year', year)
      .eq('fiscal_period', ADJUSTMENT_PERIOD)
      // Si un guardado se quedó a medias, gana lo último.
      .order('created_at'),
    readAllPages<{ transaction_id: string | null; linked_amount: number | null }>((a, b) =>
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .order('id')
        .range(a, b),
    ),
  ]);
  if (categories.error || types.error || saved.error) throw new Error('No se pudieron leer los datos de la renta.');

  const labels = new Map(types.data.map((t) => [t.id, t.label]));
  const lent = new Map<string, number>();
  for (const loan of loans) {
    const id = loan.transaction_id!;
    // Sin monto enlazado, el préstamo cubre el gasto completo.
    lent.set(id, (lent.get(id) ?? 0) + (loan.linked_amount ?? Infinity));
  }

  return {
    groups: groupIncome(
      incomes.map((row) => ({ ...row, deductions: readDeductions(row.deductions) })),
      (row) => (row.income_type_id ? labels.get(row.income_type_id) : undefined) ?? typeName(row.type),
    ),
    ...personalSpending(expenses, categories.data, lent),
    adjustments: readAdjustments(saved.data),
    otherCurrencies: incomes.filter((i) => i.currency !== 'USD').length,
  };
}
