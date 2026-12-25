import { describe, expect, it } from 'vitest';
import type { DeductibleExpense } from './annual';
import { progressText, receiptGroups, receiptProgress, receiptsReport, taxYearEntityId } from './receipts';
import { taxYearFrom } from './year';

const expense = (id: string, extra: Partial<DeductibleExpense> = {}): DeductibleExpense => ({
  id,
  date: '2026-03-10',
  label: 'Clínica Ejemplo',
  kind: 'medical',
  amount: 100,
  hasReceipt: false,
  ...extra,
});
const expenses = [
  expense('1', { hasReceipt: true }),
  expense('2', { date: '2026-05-01', amount: 40 }),
  expense('3', { amount: -30 }),
  expense('4', { kind: 'costs', amount: 25.5 }),
];

describe('comprobantes del año', () => {
  it('agrupa, ordena por fecha y resta los reembolsos sin pedirles factura', () => {
    expect(receiptGroups(expenses).map((g) => [g.kind, g.total, g.items.map((e) => e.id)])).toEqual([
      ['costs', 25.5, ['4']],
      ['medical', 110, ['2', '1']],
    ]);
  });

  it('dice cuántos faltan y por cuánto', () => {
    expect(receiptProgress(expenses)).toEqual({ total: 3, withReceipt: 1, missingAmount: 65.5 });
    expect(progressText(receiptProgress(expenses))).toBe('1 de 3 gastos con comprobante. Faltan los de $65.50.');
    expect(progressText(receiptProgress([expenses[0]!]))).toBe('Tu gasto tiene comprobante.');
    expect(progressText(receiptProgress([]))).toContain('No hay gastos');
  });

  it('el reporte trae cada gasto y su total', () => {
    const { tables } = receiptsReport(expenses, 2026);
    expect(tables[1]!.rows.map((r) => r.cells)).toEqual([
      ['2026-05-01', 'Clínica Ejemplo', 'Falta', 40],
      ['2026-03-10', 'Clínica Ejemplo', 'Sí', 100],
      ['Total', null, null, 140],
    ]);
  });

  it('cada año tiene su propio uuid', () => {
    expect(taxYearEntityId(2026)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-0{8}2026$/);
  });

  it.each([
    ['2026', 2026],
    ['2025', 2026],
    ['2028', 2026],
    ['2026.5', 2026],
    [undefined, 2026],
  ])('año pedido %s', (asked, year) => {
    expect(taxYearFrom(asked, '2027-02-01')).toEqual({ year, currentYear: 2027 });
  });
});
