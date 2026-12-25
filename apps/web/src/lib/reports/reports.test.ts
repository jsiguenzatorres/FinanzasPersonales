import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildPivot, type Fact } from '@flowfinance/shared/utils';
import { emptyLabels } from '@/lib/dashboard/panel/facts';
import { cellText, reportFileName } from './format';
import { buildPdf, pdfText } from './pdf';
import { factsReportTable, pivotReportTable } from './pivot-report';
import { tableWithTotals, totalKpis } from './rows';
import type { Report } from './types';
import { buildXlsx, columnName } from './xlsx';

const now = new Date(2026, 11, 24, 10, 30);
const RANGE = { from: '2026-12-01', to: '2026-12-31' };

const fact = (over: Partial<Fact>): Fact => ({
  id: 'e:1',
  flow: 'expense',
  date: '2026-12-10',
  amount: 10,
  category: 'comida',
  group: 'comida',
  moneyClass: 'need',
  payment: 'visa',
  terms: 'single',
  merchant: 'none',
  space: 'personal',
  person: 'me',
  label: 'Compra',
  ...over,
});
const labels = {
  ...emptyLabels(),
  category: { comida: 'Comida', hogar: 'Hogar' },
  payment: { visa: 'Visa Ejemplo', efectivo: 'Efectivo' },
  terms: { single: 'Un solo pago', zero_rate: 'Cuotas a tasa cero' },
};
const facts = [
  fact({ id: 'e:1', amount: 60 }),
  fact({
    id: 'e:2',
    amount: 30,
    category: 'hogar',
    terms: 'zero_rate',
    note: '12 cuotas a tasa cero',
  }),
  fact({ id: 'e:3', amount: 10, payment: 'efectivo' }),
];
const pivot = (over = {}) => ({
  rows: ['payment' as const, 'category' as const],
  column: null,
  measure: 'expense' as const,
  grain: 'month' as const,
  range: RANGE,
  ...over,
});
const summary = pivotReportTable({
  title: 'Resumen',
  table: buildPivot(facts, pivot()),
  rowTitle: 'Fuente y categoría',
  columnBy: null,
  measure: 'expense',
  grain: 'month',
  labels,
  currency: 'USD',
});
const report: Report = {
  title: 'Gastos por fuente',
  fileName: 'gastos-Diciembre de 2026',
  subtitle: 'Diciembre de 2026',
  filters: ['Categoría: Comida & <Hogar>'],
  kpis: [{ label: 'Total', value: 100, type: 'money', currency: 'USD' }],
  charts: [
    {
      kind: 'bars',
      title: 'Por fuente',
      type: 'money',
      currency: 'USD',
      color: 'expense',
      items: [{ label: 'Visa Ejemplo', value: 90 }],
    },
    {
      kind: 'columns',
      title: 'Evolución',
      type: 'money',
      currency: 'USD',
      labels: ['1 dic', '2 dic'],
      series: [{ label: 'Gastos', color: 'expense', values: [60, 40] }],
    },
  ],
  tables: [summary, factsReportTable('Movimientos', facts, labels, 'USD')],
  notes: ['Una nota.'],
};

const unzip = (file: Uint8Array) =>
  Object.fromEntries(Object.entries(unzipSync(file)).map(([k, v]) => [k, strFromU8(v)]));

describe('tabla del resumen', () => {
  it('lleva los dos niveles, el porcentaje de cada uno y el total', () => {
    expect(summary.rows).toEqual([
      { cells: ['Visa Ejemplo', 90, 90], kind: 'group' },
      { cells: ['Comida', 60, 60], level: 1 },
      { cells: ['Hogar', 30, 30], level: 1 },
      { cells: ['Efectivo', 10, 10], kind: 'group' },
      { cells: ['Comida', 10, 10], level: 1 },
      { cells: ['Total', 100, 100], kind: 'total' },
    ]);
  });

  it('con columnas no pone porcentajes, y una celda sin movimientos queda vacía', () => {
    const table = pivotReportTable({
      title: 'Resumen',
      table: buildPivot(facts, pivot({ rows: ['payment'], column: 'category' })),
      rowTitle: 'Fuente',
      columnBy: 'category',
      measure: 'expense',
      grain: 'month',
      labels,
      currency: 'USD',
    });
    expect(table.columns.map((c) => c.label)).toEqual(['Fuente', 'Comida', 'Hogar', 'Total']);
    expect(table.rows[1]!.cells).toEqual(['Efectivo', 10, null, 10]);
    expect(table.rows[2]!.cells).toEqual(['Total', 70, 30, 100]);
  });

  it('el detalle dice en cuántas cuotas se compró', () => {
    const table = factsReportTable('Movimientos', facts, labels, 'USD');
    const terms = table.columns.findIndex((c) => c.label === 'Forma de pago');
    expect(table.rows.map((r) => r.cells[terms])).toEqual([
      'Un solo pago',
      '12 cuotas a tasa cero',
      'Un solo pago',
    ]);
  });
});

describe('totales', () => {
  it('uno por moneda, sin sumar monedas distintas ni perder centavos', () => {
    const table = tableWithTotals(
      {
        title: 'T',
        columns: [
          { label: 'A', type: 'text' },
          { label: 'Monto', type: 'money' },
        ],
        rows: [
          { currency: 'USD', cells: ['a', 0.1] },
          { currency: 'USD', cells: ['b', 0.2] },
          { currency: 'EUR', cells: ['c', 5] },
        ],
      },
      [1],
    );
    expect(table.rows.slice(3).map((r) => r.cells)).toEqual([
      ['Total EUR', 5],
      ['Total USD', 0.3],
    ]);
    expect(totalKpis('Saldo', table, 1).map((k) => k.label)).toEqual([
      'Saldo (EUR)',
      'Saldo (USD)',
    ]);
  });
});

describe('formato', () => {
  it('fechas sin zona horaria, porcentajes en puntos y vacíos', () => {
    expect(cellText('2026-12-01', 'date', 'USD')).toBe('01/12/2026');
    expect(cellText(12.4, 'percent', 'USD')).toBe('12 %');
    expect(cellText(null, 'money', 'USD')).toBe('');
  });

  it('el nombre del archivo no lleva tildes ni signos', () => {
    expect(reportFileName({ fileName: 'préstamos: Año 2026' }, 'pdf', now)).toBe(
      'novacashtera-prestamos-ano-2026-2026-12-24.pdf',
    );
  });
});

describe('Excel', () => {
  const files = unzip(buildXlsx(report, now));
  const sheet = files['xl/worksheets/sheet1.xml']!;

  it('una hoja por tabla, más la de la evolución', () => {
    const names = [...files['xl/workbook.xml']!.matchAll(/<sheet name="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(names).toEqual(['Resumen', 'Evolución', 'Movimientos']);
  });

  it('los montos son números y los textos van escapados', () => {
    expect(sheet).toContain('<v>90</v>');
    expect(sheet).toContain('Comida &amp; &lt;Hogar&gt;');
    expect(sheet).toContain('outlineLevel="1"');
  });

  it('las fechas son fechas de Excel', () => {
    // 10/12/2026
    expect(files['xl/worksheets/sheet3.xml']).toContain('<v>46366</v>');
    expect(files['xl/worksheets/sheet3.xml']).toContain('<autoFilter ref="A5:H8"/>');
  });

  it('un texto que parece fórmula se queda como texto', () => {
    const out = unzip(
      buildXlsx(
        {
          title: 'T',
          fileName: 't',
          tables: [
            {
              title: "=1+1 [a]/b's muy largo para una hoja de Excel",
              currency: 'USD',
              columns: [{ label: 'A', type: 'text' }],
              rows: [{ cells: ['=HYPERLINK("http://ejemplo.com")\u0007'] }],
            },
          ],
        },
        now,
      ),
    );
    const xml = out['xl/worksheets/sheet1.xml']!;
    expect(xml).not.toContain('<f>');
    expect(xml).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;');
    expect(xml).not.toContain('\u0007');
    const name = /<sheet name="([^"]+)"/.exec(out['xl/workbook.xml']!)![1]!;
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[[\]:*?/\\']/);
  });

  it('nombra las columnas después de la Z', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
  });
});

describe('PDF', () => {
  it('se crea, también sin tablas ni cifras', () => {
    for (const r of [report, { title: 'Vacío', fileName: 'vacio', tables: [] }]) {
      const bytes = new Uint8Array(buildPdf(r, now));
      expect(strFromU8(bytes.slice(0, 5))).toBe('%PDF-');
    }
  });

  it('quita lo que la letra no puede dibujar y conserva el español', () => {
    expect(pdfText('🍔 Comida rápida «Ñandú» → 5 €')).toBe('Comida rápida «Ñandú» › 5 €');
    expect(pdfText('−5\u00a0%')).toBe('-5 %');
  });
});
