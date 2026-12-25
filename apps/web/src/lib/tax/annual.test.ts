import { describe, expect, it } from 'vitest';
import {
  deductibleExpenses,
  deductionTotals,
  defaultsFor,
  estimateFrom,
  groupIncome,
  type TaxExpenseRow,
  type TaxIncomeRow,
} from './annual';
import { filingText, taxLines, taxReport } from './report';

const row = (over: Partial<TaxIncomeRow>): TaxIncomeRow => ({
  gross_amount: 1_500,
  net_amount: 1_361.25,
  currency: 'USD',
  income_date: '2026-01-31',
  type: 'salary',
  income_type_id: null,
  source_name: 'Empresa Ejemplo',
  ...over,
});
const label = (r: TaxIncomeRow) => r.type;
const noExtras = { costs: 0, medical: 0, education: 0 };

describe('groupIncome', () => {
  it('separa ISSS, AFP y renta aunque el mes venga en dos quincenas', () => {
    // $1,500: ISSS 30 (tope de $1,000), AFP 108.75; lo demás, 124.25, es renta.
    const half = { gross_amount: 750, net_amount: 618.5 };
    const [salary] = groupIncome([row(half), row({ ...half, income_date: '2026-01-15' })], label);
    expect(salary).toMatchObject({ gross: 1_500, isss: 30, afp: 108.75, withheld: 124.25, taxable: true });
  });

  it('usa el ISSS, la AFP y la renta registrados, y otros descuentos no cuentan como renta', () => {
    const deductions = [
      { name: 'ISSS', type: 'isss' as const, amount: 30 },
      { name: 'AFP', type: 'afp' as const, amount: 100 },
      { name: 'Renta', type: 'isr' as const, amount: 90 },
      { name: 'Otros descuentos', type: 'other' as const, amount: 50 },
    ];
    const [salary] = groupIncome([row({ net_amount: 1_230, deductions })], label);
    expect(salary).toMatchObject({ isss: 30, afp: 100, withheld: 90, missingDeductions: false });
  });

  it('si solo una quincena trae detalle, estima lo que falta sin pasar los topes del mes', () => {
    const half = { gross_amount: 750, net_amount: 618.5 };
    const deductions = [
      { name: 'ISSS', type: 'isss' as const, amount: 15 },
      { name: 'AFP', type: 'afp' as const, amount: 54.38 },
      { name: 'Renta', type: 'isr' as const, amount: 62.12 },
    ];
    const [salary] = groupIncome([row({ ...half, deductions }), row({ ...half, income_date: '2026-01-15' })], label);
    expect(salary).toMatchObject({ isss: 30, afp: 108.75, withheld: 124.25 });
  });

  it('reconoce el aguinaldo hasta $1,500 y la quincena 25 completa, sin cotizaciones', () => {
    const [salary] = groupIncome(
      [
        row({ source_name: 'Aguinaldo 2026', gross_amount: 1_800, net_amount: 1_770 }),
        row({ source_name: 'Quincena 25', gross_amount: 600, net_amount: 600 }),
      ],
      label,
    );
    expect(salary).toMatchObject({ exempt: 2_100, isss: 0, afp: 0, withheld: 30, missingDeductions: false });
  });

  it('avisa si un salario no trae ningún descuento y no inventa cotizaciones', () => {
    const [salary] = groupIncome([row({ net_amount: 1_500 })], label);
    expect(salary).toMatchObject({ missingDeductions: true, isss: 0, afp: 0, withheld: 0 });
  });

  it('deja sin marcar lo que quizá no paga renta y no cuenta otras monedas', () => {
    const groups = groupIncome(
      [row({}), row({ type: 'loan_payment' }), row({ type: 'eventual' }), row({ currency: 'EUR' })],
      label,
    );
    expect(groups.map((g) => [g.label, g.taxable])).toEqual([
      ['salary', true],
      ['loan_payment', false],
      ['eventual', false],
    ]);
  });
});

describe('gastos deducibles', () => {
  const categories = [
    { id: 'm', name: 'Médico / Consultas' },
    { id: 'c', name: 'Colegiatura / Universidad' },
    { id: 'g', name: 'Gimnasio / Deporte' },
  ];
  const tx = (id: string, category_id: string | null, amount: number, kind = 'expense', extra: Partial<TaxExpenseRow> = {}): TaxExpenseRow => ({
    id,
    kind,
    amount,
    currency: 'USD',
    category_id,
    transaction_date: '2026-03-10',
    merchant_name: null,
    description: null,
    receipt_url: null,
    is_tax_deductible: false,
    ...extra,
  });
  it('resta reembolsos y lo prestado a otra persona', () => {
    const found = deductibleExpenses(
      [tx('1', 'm', 200), tx('2', 'm', 50, 'refund'), tx('3', 'm', 100), tx('4', 'c', 300), tx('5', 'g', 40)],
      categories,
      new Map([
        ['3', Infinity],
        ['4', 100],
      ]),
      new Set(),
    );
    expect(deductionTotals(found)).toEqual({ costs: 0, medical: 150, education: 200 });
  });

  it('lo marcado como de la actividad cuenta una sola vez, con o sin categoría', () => {
    const mark = { is_tax_deductible: true };
    const found = deductibleExpenses(
      [tx('1', 'm', 80, 'expense', mark), tx('2', null, 20, 'cc_charge', mark), tx('3', null, 9, 'expense', { ...mark, currency: 'EUR' })],
      categories,
      new Map(),
      new Set(),
    );
    expect(deductionTotals(found)).toEqual({ costs: 100, medical: 0, education: 0 });
  });

  it('tiene comprobante si se leyó de un recibo o tiene un archivo adjunto', () => {
    const found = deductibleExpenses(
      [tx('1', 'm', 1), tx('2', 'm', 1, 'expense', { receipt_url: 'a/b.jpg' }), tx('3', 'm', 1, 'expense', { merchant_name: 'Clínica' })],
      categories,
      new Map(),
      new Set(['3']),
    );
    expect(found.map((e) => [e.label, e.hasReceipt])).toEqual([
      ['Médico / Consultas', false],
      ['Médico / Consultas', true],
      ['Clínica', true],
    ]);
  });
});

describe('estimateFrom', () => {
  const year = Array.from({ length: 12 }, (_, i) =>
    row({ income_date: `2026-${String(i + 1).padStart(2, '0')}-28`, net_amount: 1_237 }),
  );

  it('un asalariado de $1,500 al mes con la retención de las tablas', () => {
    const groups = groupIncome(year, label);
    const e = estimateFrom(groups, { ...defaultsFor(groups), ...noExtras, medical: 1_000 });
    // 18,000 − AFP 1,305 − ISSS 360 − médicos 800 = 15,535
    expect(e).toMatchObject({ taxable: 15_535, tax: 1_998.43, withheld: 1_491, balance: 507.43, filing: 'required' });
    const lines = taxLines(e);
    expect(lines.reduce((t, l) => t + l.amount, 0)).toBeCloseTo(e.taxable, 2);
    expect(filingText(e, 2026)).toContain('30 de abril de 2027');
    expect(taxReport(e, 2026, ['Laboral']).tables[0]!.rows.at(-1)!.cells).toEqual(['Renta imponible', 15_535]);
  });

  it('lo exento nunca pasa del salario', () => {
    const groups = groupIncome([row({})], label);
    expect(estimateFrom(groups, { ...noExtras, exempt: 9_999, withheld: 0 }).exempt).toBe(1_500);
  });
});
