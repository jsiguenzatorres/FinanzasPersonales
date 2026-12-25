import { tableWithTotals } from '@/lib/reports/rows';
import type { Report, ReportChart, ReportRow, ReportTable } from '@/lib/reports/types';
import type { CurrencyStatement, Statement, StatementRow } from './statement';

/** «31 de diciembre de 2026». */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Los pendientes, primero por la fuente del dinero y dentro de cada una por categoría. */
export function groupBySource(rows: readonly StatementRow[]) {
  const group = (list: readonly StatementRow[], key: 'source' | 'category') => {
    const groups = new Map<string, StatementRow[]>();
    for (const row of list) {
      const label = row.loan[key];
      groups.set(label, [...(groups.get(label) ?? []), row]);
    }
    return [...groups]
      .map(([label, own]) => ({ label, rows: own, total: totalsOf(own) }))
      .sort((a, b) => b.total.balance - a.total.balance || a.label.localeCompare(b.label, 'es'));
  };
  return group(rows, 'source').map((source) => ({
    ...source,
    categories: group(source.rows, 'category'),
  }));
}

function totalsOf(rows: readonly StatementRow[]) {
  const add = (of: (row: StatementRow) => number) =>
    rows.reduce((total, row) => total + Math.round(of(row) * 100), 0) / 100;
  return {
    lent: add((r) => r.loan.original),
    paid: add((r) => r.paid),
    balance: add((r) => r.balance),
  };
}

function detailTable(statement: CurrencyStatement, title: string): ReportTable {
  const rows = groupBySource(statement.open).flatMap((source): ReportRow[] => [
    {
      kind: 'group',
      cells: [source.label, null, null, source.total.lent, source.total.paid, source.total.balance],
    },
    ...source.categories.flatMap((category): ReportRow[] => [
      {
        kind: 'group',
        level: 1,
        cells: [
          category.label,
          null,
          null,
          category.total.lent,
          category.total.paid,
          category.total.balance,
        ],
      },
      ...category.rows.map(({ loan, paid, balance }) => ({
        level: 2,
        cells: [loan.concept, loan.date, loan.terms, loan.original, paid, balance],
      })),
    ]),
  ]);
  return tableWithTotals(
    {
      title,
      currency: statement.currency,
      columns: [
        { label: 'Fuente, categoría y concepto', type: 'text' },
        { label: 'Fecha', type: 'date' },
        { label: 'Forma de pago', type: 'text' },
        { label: 'Prestado', type: 'money' },
        { label: 'Abonado', type: 'money' },
        { label: 'Pendiente', type: 'money' },
      ],
      rows,
    },
    [3, 4, 5],
  );
}

/** Lo mismo que se ve en la pantalla, como reporte para PDF o Excel. Lo lee la persona que debe. */
export function statementReport(statement: Statement, lender: string): Report {
  const several = statement.currencies.length > 1;
  const named = (title: string, currency: string) => (several ? `${title} (${currency})` : title);
  const charts: ReportChart[] = [];
  const tables: ReportTable[] = [];

  for (const own of statement.currencies) {
    const { currency } = own;
    const money = { type: 'money' as const, currency };
    if (own.bySource.length > 1) {
      charts.push({
        kind: 'bars',
        title: named('Saldo pendiente por fuente', currency),
        ...money,
        color: 'expense',
        items: own.bySource,
      });
    }
    if (own.byCategory.length > 1) {
      charts.push({
        kind: 'bars',
        title: named('Saldo pendiente por categoría', currency),
        ...money,
        color: 'family',
        items: own.byCategory,
      });
    }
    if (own.evolution.filter((month) => month.value > 0).length > 1) {
      charts.push({
        kind: 'columns',
        title: named('Saldo al cierre de cada mes', currency),
        ...money,
        labels: own.evolution.map((month) => month.label),
        series: [
          {
            label: 'Saldo',
            color: 'expense',
            values: own.evolution.map((month) => month.value),
          },
        ],
      });
    }

    tables.push({
      title: named(`Movimiento de ${own.month.label.toLowerCase()}`, currency),
      currency,
      columns: [
        { label: 'Concepto', type: 'text' },
        { label: 'Monto', type: 'money' },
      ],
      rows: [
        { cells: ['Saldo al empezar el mes', own.month.opening] },
        { cells: ['+ Préstamos y compras del mes', own.month.lent] },
        { cells: ['- Abonos del mes', own.month.paid] },
        { kind: 'total', cells: ['Saldo pendiente', own.pending] },
      ],
    });
    if (own.open.length > 0) {
      tables.push(detailTable(own, named('Detalle por fuente y categoría', currency)));
    }
    if (own.due.length > 0) {
      tables.push({
        title: named('Próximos pagos', currency),
        currency,
        columns: [
          { label: 'Fecha', type: 'date' },
          { label: 'Concepto', type: 'text' },
          { label: 'Qué es', type: 'text' },
          { label: 'Monto', type: 'money' },
        ],
        rows: own.due.map((item) => ({
          cells: [item.date, item.loan.concept, dueLabel(item), item.amount],
        })),
      });
    }
    if (own.payments.length > 0) {
      const interest = own.payments.some((payment) => payment.amount !== payment.capital);
      tables.push(
        tableWithTotals(
          {
            title: named('Abonos realizados', currency),
            currency,
            columns: [
              { label: 'Fecha', type: 'date' },
              { label: 'Se abonó a', type: 'text' },
              { label: 'Fuente', type: 'text' },
              ...(interest ? [{ label: 'Bajó la deuda', type: 'money' as const }] : []),
              { label: 'Monto', type: 'money' },
            ],
            rows: own.payments.map((payment) => ({
              cells: [
                payment.date,
                payment.loan.concept,
                payment.loan.source,
                ...(interest ? [payment.capital] : []),
                payment.amount,
              ],
            })),
          },
          interest ? [3, 4] : [3],
        ),
      );
    }
    if (own.settled.length > 0) {
      tables.push(
        tableWithTotals(
          {
            title: named('Ya pagados', currency),
            currency,
            columns: [
              { label: 'Concepto', type: 'text' },
              { label: 'Fecha', type: 'date' },
              { label: 'Fuente', type: 'text' },
              { label: 'Categoría', type: 'text' },
              { label: 'Prestado', type: 'money' },
            ],
            rows: own.settled.map(({ loan }) => ({
              cells: [loan.concept, loan.date, loan.source, loan.category, loan.original],
            })),
          },
          [4],
        ),
      );
    }
  }

  return {
    title: `Estado de cuenta de ${statement.person}`,
    fileName: `estado de cuenta ${statement.person}`,
    subtitle: `Al ${longDate(statement.cut)} · Preparado por ${lender}`,
    kpis: statement.currencies.flatMap((own) =>
      (
        [
          ['Saldo pendiente', own.pending],
          ['Total prestado', own.lent],
          ['Total abonado', own.paid],
          ['Vencido', own.overdue],
        ] as const
      ).map(([label, value]) => ({
        label: named(label, own.currency),
        value,
        type: 'money' as const,
        currency: own.currency,
      })),
    ),
    charts,
    tables,
    notes: statementNotes(statement, lender),
  };
}

export function dueLabel(item: { kind: 'agreed' | 'bank'; overdue: boolean }): string {
  if (item.kind === 'bank') return 'Cuota que cobra el banco';
  return item.overdue ? 'Vencido' : 'Fecha acordada';
}

export function statementNotes(statement: Statement, lender: string): string[] {
  const all = statement.currencies;
  return [
    ...(all.some((c) => c.due.some((d) => d.kind === 'bank'))
      ? [
          'La cuota que cobra el banco es la de la tarjeta con la que se hizo la compra: sirve de guía para saber cuánto abonar cada mes.',
        ]
      : []),
    ...(all.some((c) => [...c.open, ...c.settled].some((r) => r.loan.kind === 'portfolio'))
      ? [
          'En los préstamos con intereses, el saldo es el capital que falta; cada pago cubre también los intereses de su cuota.',
        ]
      : []),
    `¿Algo no cuadra? Escríbele a ${lender} para corregirlo.`,
  ];
}
