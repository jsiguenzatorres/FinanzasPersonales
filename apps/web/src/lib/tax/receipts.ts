import { sumMoney } from '@flowfinance/shared/utils';
import type { Report, ReportRow } from '@/lib/reports/types';
import type { DeductibleExpense, DeductionKind } from './annual';
import { money } from './report';

export const DEDUCTION_LABELS: Record<DeductionKind, string> = {
  costs: 'Gastos de tu actividad',
  medical: 'Gastos médicos',
  education: 'Colegiatura',
};
const ORDER: DeductionKind[] = ['costs', 'medical', 'education'];

/** Los documentos del año que no son de un gasto (constancias) se adjuntan a este tipo, con el año en el id. */
export const TAX_YEAR_ENTITY = 'tax_year';
/** `attachments.entity_id` es un uuid. Se repite entre usuarios sin mezclarlos: cada adjunto tiene su dueño. */
export const taxYearEntityId = (year: number) => `00000000-0000-4000-8000-${String(year).padStart(12, '0')}`;

export interface ReceiptGroup {
  kind: DeductionKind;
  label: string;
  /** Con los reembolsos ya restados: lo mismo que usa la estimación. */
  total: number;
  /** Solo gastos: un reembolso no lleva comprobante. */
  items: DeductibleExpense[];
}

export function receiptGroups(expenses: readonly DeductibleExpense[]): ReceiptGroup[] {
  return ORDER.flatMap((kind) => {
    const own = expenses.filter((e) => e.kind === kind);
    const items = own.filter((e) => e.amount > 0).sort((a, b) => b.date.localeCompare(a.date));
    return items.length === 0
      ? []
      : [{ kind, label: DEDUCTION_LABELS[kind], total: Math.max(0, sumMoney(own.map((e) => e.amount))), items }];
  });
}

export interface ReceiptProgress {
  total: number;
  withReceipt: number;
  missingAmount: number;
}

export function receiptProgress(expenses: readonly DeductibleExpense[]): ReceiptProgress {
  const items = expenses.filter((e) => e.amount > 0);
  const missing = items.filter((e) => !e.hasReceipt);
  return {
    total: items.length,
    withReceipt: items.length - missing.length,
    missingAmount: sumMoney(missing.map((e) => e.amount)),
  };
}

export function progressText({ total, withReceipt, missingAmount }: ReceiptProgress): string {
  if (total === 0) return 'No hay gastos deducibles registrados en este año.';
  if (withReceipt === total) return total === 1 ? 'Tu gasto tiene comprobante.' : `Tus ${total} gastos tienen comprobante.`;
  return `${withReceipt} de ${total} gastos con comprobante. Faltan los de ${money(missingAmount)}.`;
}

export function receiptsReport(expenses: readonly DeductibleExpense[], year: number): Report {
  const progress = receiptProgress(expenses);
  return {
    title: 'Comprobantes de renta',
    fileName: `comprobantes-renta-${year}`,
    subtitle: `Año ${year} · El Salvador`,
    kpis: [
      { label: 'Gastos deducibles', value: progress.total, type: 'count' },
      { label: 'Con comprobante', value: progress.withReceipt, type: 'count' },
      { label: 'Sin comprobante', value: progress.missingAmount, type: 'money', currency: 'USD' },
    ],
    tables: receiptGroups(expenses).map((group) => ({
      title: group.label,
      currency: 'USD',
      columns: [
        { label: 'Fecha', type: 'date' as const },
        { label: 'Gasto', type: 'text' as const },
        { label: 'Comprobante', type: 'text' as const },
        { label: 'Monto', type: 'money' as const },
      ],
      rows: [
        ...group.items.map((e): ReportRow => ({ cells: [e.date, e.label, e.hasReceipt ? 'Sí' : 'Falta', e.amount] })),
        { kind: 'total' as const, cells: ['Total', null, null, sumMoney(group.items.map((e) => e.amount))] },
      ],
    })),
    notes: ['Los montos no incluyen lo que pagaste por otra persona. Los reembolsos se restan en la estimación, no aquí.'],
  };
}
