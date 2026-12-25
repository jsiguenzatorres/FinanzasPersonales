import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { readDeductions } from '@/lib/income/deductions';
import { readAllPages } from '@/lib/read-all-pages';
import { ADJUSTMENT_PERIOD, readAdjustments, type TaxAdjustments } from './adjustments';
import {
  deductibleExpenses,
  deductionTotals,
  groupIncome,
  type DeductibleExpense,
  type DeductionKind,
  type IncomeGroup,
  type TaxExpenseRow,
  type TaxIncomeRow,
} from './annual';
import { FILED_PERIOD } from './filing';
import { receiptProgress, type ReceiptProgress } from './receipts';

export interface TaxYearData {
  groups: IncomeGroup[];
  /** Lo que se puede restar, por renglón. */
  spending: Record<DeductionKind, number>;
  receipts: ReceiptProgress;
  /** El usuario dijo que ya presentó la declaración de este año. */
  filed: boolean;
  /** Ingresos en otra moneda, que la estimación no cuenta. */
  otherCurrencies: number;
  adjustments: TaxAdjustments;
}

type Client = SupabaseClient<Database>;

const yearRange = (year: number) => ({ from: `${year}-01-01`, to: `${year}-12-31` });

/** Los gastos deducibles de un año y si cada uno tiene su factura. */
export async function loadDeductibleExpenses(supabase: Client, userId: string, year: number): Promise<DeductibleExpense[]> {
  const { from, to } = yearRange(year);
  const [expenses, categories, loans, files] = await Promise.all([
    readAllPages<TaxExpenseRow>((a, b) =>
      supabase
        .from('transactions')
        .select(
          'id, kind, amount, currency, category_id, transaction_date, merchant_name, description, receipt_url, is_tax_deductible',
        )
        .eq('user_id', userId)
        .in('kind', ['expense', 'cc_charge', 'refund'])
        .or('category_id.not.is.null,is_tax_deductible.eq.true')
        .neq('status', 'void')
        .is('deleted_at', null)
        .gte('transaction_date', from)
        .lte('transaction_date', to)
        .order('id')
        .range(a, b),
    ),
    supabase.from('categories').select('id, name').eq('is_system', true),
    readAllPages<{ transaction_id: string | null; linked_amount: number | null }>((a, b) =>
      supabase
        .from('family_loans')
        .select('transaction_id, linked_amount')
        .eq('user_id', userId)
        .not('transaction_id', 'is', null)
        .order('id')
        .range(a, b),
    ),
    // Una nota de voz no es un comprobante.
    readAllPages<{ entity_id: string }>((a, b) =>
      supabase
        .from('attachments')
        .select('entity_id')
        .eq('user_id', userId)
        .eq('entity_type', 'transaction')
        .in('file_type', ['image', 'document'])
        .order('id')
        .range(a, b),
    ),
  ]);
  if (categories.error) throw new Error('No se pudieron leer las categorías.');

  const lent = new Map<string, number>();
  for (const loan of loans) {
    const id = loan.transaction_id!;
    // Sin monto enlazado, el préstamo cubre el gasto completo.
    lent.set(id, (lent.get(id) ?? 0) + (loan.linked_amount ?? Infinity));
  }
  return deductibleExpenses(expenses, categories.data, lent, new Set(files.map((f) => f.entity_id)));
}

/** Lo registrado en un año que sirve para estimar la renta: ingresos ya cobrados y gastos deducibles. */
export async function loadTaxYear(
  supabase: Client,
  userId: string,
  year: number,
  typeName: (type: string) => string,
): Promise<TaxYearData> {
  const { from, to } = yearRange(year);
  const [incomes, expenses, types, saved] = await Promise.all([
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
    loadDeductibleExpenses(supabase, userId, year),
    supabase.from('catalog_items').select('id, label').eq('kind', 'income_type'),
    supabase
      .from('tax_records')
      .select('type, deduction_category, amount, is_validated, fiscal_period')
      .eq('user_id', userId)
      .eq('fiscal_year', year)
      .in('fiscal_period', [ADJUSTMENT_PERIOD, FILED_PERIOD])
      // Si un guardado se quedó a medias, gana lo último.
      .order('created_at'),
  ]);
  if (types.error || saved.error) throw new Error('No se pudieron leer los datos de la renta.');

  const labels = new Map(types.data.map((t) => [t.id, t.label]));
  return {
    groups: groupIncome(
      incomes.map((row) => ({ ...row, deductions: readDeductions(row.deductions) })),
      (row) => (row.income_type_id ? labels.get(row.income_type_id) : undefined) ?? typeName(row.type),
    ),
    spending: deductionTotals(expenses),
    receipts: receiptProgress(expenses),
    adjustments: readAdjustments(saved.data.filter((row) => row.fiscal_period === ADJUSTMENT_PERIOD)),
    filed: saved.data.some((row) => row.fiscal_period === FILED_PERIOD),
    otherCurrencies: incomes.filter((i) => i.currency !== 'USD').length,
  };
}
