import { describe, expect, it } from 'vitest';
import { buildPdf } from '@/lib/reports/pdf';
import { loanConcept } from './load';
import { groupByPerson } from './people';
import { groupBySource, statementReport } from './report';
import { buildStatement, worthSending, type StatementLoan } from './statement';

const loan = (id: string, extra: Partial<StatementLoan> = {}): StatementLoan => ({
  id,
  kind: 'family',
  person: 'Persona Ejemplo',
  email: null,
  reminders: true,
  concept: `Compra ${id}`,
  source: 'Banco Ejemplo Clásica',
  category: 'Hogar',
  terms: 'Un solo pago',
  currency: 'USD',
  date: '2026-10-05',
  original: 100,
  balance: 100,
  dueDate: null,
  dueAmount: 100,
  payments: [],
  plan: null,
  planShare: 1,
  ...extra,
});
const pay = (id: string, date: string, amount: number, capital = amount) => ({
  id,
  date,
  amount,
  capital,
});

describe('buildStatement', () => {
  const loans = [
    loan('a', {
      original: 300,
      balance: 150.1,
      payments: [pay('p1', '2026-11-10', 49.9), pay('p2', '2027-01-02', 100)],
    }),
    loan('b', { date: '2026-12-12', original: 80, balance: 80, source: 'Dinero propio' }),
    loan('c', {
      original: 40,
      balance: 0,
      payments: [pay('p3', '2026-12-20', 40)],
    }),
    loan('d', { date: '2027-01-01', original: 500, balance: 500 }),
  ];
  const [usd] = buildStatement('Persona Ejemplo', loans, '2026-12-31').currencies;

  it('deja fuera lo que pasó después del corte', () => {
    expect(usd!.open.map((r) => [r.loan.id, r.paid, r.balance])).toEqual([
      ['a', 49.9, 250.1],
      ['b', 0, 80],
    ]);
    expect(usd!.payments.map((p) => p.id)).toEqual(['p3', 'p1']);
  });

  it('los totales cuadran: prestado menos abonado es lo pendiente', () => {
    expect(usd).toMatchObject({ lent: 420, paid: 89.9, pending: 330.1 });
    expect(Math.round((usd!.lent - usd!.paid) * 100)).toBe(33010);
    expect(usd!.bySource).toEqual([
      { label: 'Banco Ejemplo Clásica', value: 250.1 },
      { label: 'Dinero propio', value: 80 },
    ]);
  });

  it('el movimiento del mes lleva del saldo anterior al pendiente', () => {
    const { opening, lent, paid } = usd!.month;
    expect({ opening, lent, paid }).toEqual({ opening: 290.1, lent: 80, paid: 40 });
    expect(Math.round((opening + lent - paid) * 100)).toBe(Math.round(usd!.pending * 100));
    expect(usd!.evolution.map((m) => m.value)).toEqual([0, 0, 0, 340, 290.1, 330.1]);
  });

  it('separa las monedas', () => {
    const { currencies } = buildStatement(
      'Persona Ejemplo',
      [loan('a'), loan('e', { currency: 'EUR', original: 20, balance: 20 })],
      '2026-12-31',
    );
    expect(currencies.map((c) => [c.currency, c.pending])).toEqual([
      ['EUR', 20],
      ['USD', 100],
    ]);
  });

  it('marca lo vencido y calcula la cuota del banco solo por la parte de la persona', () => {
    const [own] = buildStatement(
      'Persona Ejemplo',
      [
        loan('v', { dueDate: '2026-12-15' }),
        loan('hoy', { dueDate: '2026-12-31' }),
        loan('q', {
          original: 600,
          balance: 600,
          planShare: 0.5,
          plan: {
            total_amount: 1200,
            installments_count: 12,
            installment_amount: 100,
            first_billing_date: '2026-11-20',
            status: 'active',
          },
        }),
      ],
      '2026-12-31',
    ).currencies;
    expect(own!.overdue).toBe(100);
    expect(own!.due.map((d) => [d.loan.id, d.date, d.amount, d.kind, d.overdue])).toEqual([
      ['v', '2026-12-15', 100, 'agreed', true],
      ['hoy', '2026-12-31', 100, 'agreed', false],
      ['q', '2027-01-20', 50, 'bank', false],
    ]);
  });

  it('en un préstamo con intereses la deuda baja por el capital, no por todo el pago', () => {
    const [own] = buildStatement(
      'Persona Ejemplo',
      [
        loan('i', {
          kind: 'portfolio',
          original: 500,
          balance: 455,
          dueDate: '2027-01-05',
          dueAmount: 60,
          payments: [pay('p', '2026-12-05', 60, 45)],
        }),
      ],
      '2026-12-31',
    ).currencies;
    expect(own).toMatchObject({ paid: 45, pending: 455, month: { paid: 45 } });
    expect(own!.due[0]!.amount).toBe(60);
  });

  it('se envía si debe algo o si terminó de pagar ese mes', () => {
    const settled = loan('c', { balance: 0, payments: [pay('p', '2026-12-20', 100)] });
    expect(worthSending(buildStatement('X', [loan('a')], '2026-12-31'))).toBe(true);
    expect(worthSending(buildStatement('X', [settled], '2026-12-31'))).toBe(true);
    expect(worthSending(buildStatement('X', [settled], '2027-01-31'))).toBe(false);
    expect(worthSending(buildStatement('X', [], '2027-01-31'))).toBe(false);
  });
});

describe('statementReport', () => {
  const statement = buildStatement(
    'Persona Ejemplo',
    [
      loan('a', { original: 300, balance: 250, payments: [pay('p', '2026-12-01', 50)] }),
      loan('b', { category: 'Salud' }),
      loan('c', { source: 'Dinero propio', balance: 40, original: 40 }),
      loan('z', { balance: 0, payments: [pay('q', '2026-12-02', 100)] }),
    ],
    '2026-12-31',
  );

  it('agrupa por fuente y dentro por categoría, con sus sumas', () => {
    expect(
      groupBySource(statement.currencies[0]!.open).map((s) => [
        s.label,
        s.total.balance,
        s.categories.map((c) => [c.label, c.total.balance]),
      ]),
    ).toEqual([
      [
        'Banco Ejemplo Clásica',
        350,
        [
          ['Hogar', 250],
          ['Salud', 100],
        ],
      ],
      ['Dinero propio', 40, [['Hogar', 40]]],
    ]);
  });

  it('trae el resumen, el detalle, los abonos y lo ya pagado, y se puede hacer PDF', () => {
    const report = statementReport(statement, 'Quien Prestó');
    expect(report.tables.map((t) => t.title)).toEqual([
      'Movimiento de diciembre 2026',
      'Detalle por fuente y categoría',
      'Abonos realizados',
      'Ya pagados',
    ]);
    expect(report.kpis!.map((k) => [k.label, k.value])).toEqual([
      ['Saldo pendiente', 390],
      ['Total prestado', 540],
      ['Total abonado', 150],
      ['Vencido', 0],
    ]);
    expect(report.tables[1]!.rows.at(-1)!.cells.slice(3)).toEqual([440, 50, 390]);
    expect(report.subtitle).toBe('Al 31 de diciembre de 2026 · Preparado por Quien Prestó');
    const pdf = Buffer.from(buildPdf(report, new Date('2027-01-01T12:00:00Z')));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('groupByPerson', () => {
  it('une por correo y suma los préstamos sin correo de la misma persona', () => {
    const people = groupByPerson([
      loan('a', { email: 'uno@ejemplo.com' }),
      loan('b', { person: 'persona  ejemplo' }),
      loan('c', { person: 'Otro Nombre', email: 'uno@ejemplo.com' }),
    ]);
    expect(people.map((p) => p.loans.map((l) => l.id))).toEqual([['a', 'b', 'c']]);
  });

  it('no mezcla a dos personas con el mismo nombre y distinto correo', () => {
    const people = groupByPerson([
      loan('a', { email: 'uno@ejemplo.com' }),
      loan('b', { email: 'dos@ejemplo.com' }),
      loan('c'),
    ]);
    expect(people.map((p) => [p.email, p.loans.map((l) => l.id)])).toEqual([
      ['uno@ejemplo.com', ['a']],
      ['dos@ejemplo.com', ['b']],
      [null, ['c']],
    ]);
  });
});

describe('loanConcept', () => {
  it('usa el comercio de la compra y no el nombre de la persona', () => {
    const loanRow = { delivery_method: 'transfer' };
    expect(loanConcept(loanRow, { merchant_name: 'Tienda Ejemplo', description: null })).toBe(
      'Tienda Ejemplo',
    );
    expect(
      loanConcept(loanRow, {
        merchant_name: 'Persona Ejemplo',
        description: 'Préstamo familiar — Persona Ejemplo',
      }),
    ).toBe('Transferencia');
    expect(loanConcept(loanRow, undefined)).toBe('Transferencia');
  });
});
