import {
  aggregate,
  buildPivot,
  factsInRange,
  measureValue,
  percentChange,
  periodLongLabel,
  shiftPeriod,
  type DateRange,
  type Fact,
} from '@flowfinance/shared/utils';
import type { CommitmentGroup } from '@/lib/commitments/facts';
import { unconvertedNotes, type PanelData } from '@/lib/dashboard/panel/facts';
import { scopeFacts } from '@/lib/dashboard/panel/state';
import { breakdownChart, pivotReportTable, trendReportChart } from '@/lib/reports/pivot-report';
import { tableWithTotals } from '@/lib/reports/rows';
import type { Report, ReportTable } from '@/lib/reports/types';
import { groupByPerson } from '@/lib/statements/people';
import { buildStatement, type StatementLoan } from '@/lib/statements/statement';
import { escapeHtml, mailLayout, money } from './mail';

/** Cuántos meses hacia adelante se muestran las cuotas ya comprometidas. */
const MONTHS_AHEAD = 6;

export interface MonthlyReportInput {
  /** Movimientos del mes y del anterior, para comparar. */
  data: PanelData;
  loans: readonly StatementLoan[];
  commitments: readonly CommitmentGroup[];
  currency: string;
  month: DateRange;
}

export interface MonthlySummary {
  label: string;
  income: number;
  own: number;
  family: number;
  balance: number;
  /** Cuánto cambió el gasto propio frente al mes anterior, en %. */
  change: number | null;
  /** Lo que falta que le paguen, en la moneda del usuario. */
  receivable: number;
  /** Ya comprometido en cuotas y créditos el mes que empieza. */
  committed: number;
}

const total = (facts: readonly Fact[], measure: 'expense' | 'income' | 'net') =>
  measureValue(aggregate(facts), measure);

export function monthlySummary(input: MonthlyReportInput): MonthlySummary {
  const { data, month } = input;
  const inMonth = factsInRange(data.facts, month);
  const before = factsInRange(data.facts, {
    from: shiftPeriod(month.from, 'month', -1),
    to: dayBefore(month.from),
  });
  const own = scopeFacts(inMonth, 'own');
  const ownExpense = total(own, 'expense');
  return {
    label: periodLongLabel(month.from, 'month'),
    income: total(own, 'income'),
    own: ownExpense,
    family: total(scopeFacts(inMonth, 'family'), 'expense'),
    balance: total(own, 'net'),
    change: percentChange(ownExpense, total(scopeFacts(before, 'own'), 'expense')),
    receivable: receivables(input).reduce((sum, row) => sum + row.pending, 0),
    committed: total(factsInRange(commitmentsOf(input), nextMonths(month, 1)), 'expense'),
  };
}

/** Un mes sin movimientos no amerita un correo. */
export function hasMovements({ data, month }: Pick<MonthlyReportInput, 'data' | 'month'>): boolean {
  return factsInRange(data.facts, month).length > 0;
}

/** El reporte del mes: lo gastado y lo ingresado, por fuente y categoría, quién debe y lo que ya está comprometido. */
export function monthlyReport(input: MonthlyReportInput): Report {
  const { data, currency, month } = input;
  const { labels } = data;
  const summary = monthlySummary(input);
  const inMonth = factsInRange(data.facts, month);
  const own = scopeFacts(inMonth, 'own').filter((fact) => fact.flow === 'expense');
  const family = scopeFacts(inMonth, 'family').filter((fact) => fact.flow === 'expense');
  const incomes = scopeFacts(inMonth, 'own').filter((fact) => fact.flow === 'income');
  const cell = (label: string, value: number) => ({
    label,
    value,
    type: 'money' as const,
    currency,
  });

  const pivot = (title: string, facts: Fact[], first: 'payment' | 'person'): ReportTable =>
    pivotReportTable({
      title,
      table: buildPivot(facts, {
        rows: [first, 'category'],
        column: null,
        measure: 'expense',
        grain: 'month',
        range: month,
      }),
      rowTitle: first === 'payment' ? 'Fuente y categoría' : 'Persona y categoría',
      columnBy: null,
      measure: 'expense',
      grain: 'month',
      labels,
      currency,
    });

  const owed = receivables(input);
  const ahead = commitmentsOf(input);
  const aheadRange = nextMonths(month, MONTHS_AHEAD);
  const aheadLabels = input.commitments.find((group) => group.currency === currency)?.labels;
  const aheadFacts = factsInRange(ahead, aheadRange);

  return {
    title: `Tu mes: ${summary.label.toLowerCase()}`,
    fileName: `reporte ${summary.label}`,
    subtitle: 'Reporte mensual',
    kpis: [
      cell('Ingresos', summary.income),
      cell('Gastos propios', summary.own),
      cell('Balance', summary.balance),
      cell('Gastos de familiares', summary.family),
      cell('Te deben', summary.receivable),
      cell('Próximas cuotas', summary.committed),
    ],
    charts: [
      ...(own.length > 0
        ? [
            {
              ...breakdownChart(own, 'category', 'expense', labels, currency),
              title: 'Gastos propios por categoría',
            },
            {
              ...breakdownChart(own, 'payment', 'expense', labels, currency),
              title: 'Gastos propios por fuente',
            },
            {
              ...trendReportChart(own, month, 'week', 'expense', currency),
              title: 'Gastos propios por semana',
            },
          ]
        : []),
      ...(aheadFacts.length > 0
        ? [
            {
              ...trendReportChart(aheadFacts, aheadRange, 'month', 'expense', currency),
              title: `Ya comprometido en los próximos ${MONTHS_AHEAD} meses`,
            },
          ]
        : []),
    ],
    tables: [
      ...(own.length > 0 ? [pivot('Gastos propios', own, 'payment')] : []),
      ...(family.length > 0 ? [pivot('Gastos para familiares o amigos', family, 'person')] : []),
      ...(incomes.length > 0
        ? [
            tableWithTotals(
              {
                title: 'Ingresos',
                currency,
                columns: [
                  { label: 'Fecha', type: 'date' },
                  { label: 'Descripción', type: 'text' },
                  { label: 'Monto', type: 'money' },
                ],
                rows: incomes.map((fact) => ({ cells: [fact.date, fact.label, fact.amount] })),
              },
              [2],
            ),
          ]
        : []),
      ...(owed.length > 0
        ? [
            tableWithTotals(
              {
                title: 'Quién te debe',
                currency,
                columns: [
                  { label: 'Persona', type: 'text' },
                  { label: 'Abonó en el mes', type: 'money' },
                  { label: 'Vencido', type: 'money' },
                  { label: 'Pendiente', type: 'money' },
                ],
                rows: owed.map((row) => ({
                  cells: [row.person, row.paid, row.overdue, row.pending],
                })),
              },
              [1, 2, 3],
            ),
          ]
        : []),
      ...(aheadLabels && aheadFacts.length > 0
        ? [
            {
              ...pivotReportTable({
                title: `Cuotas y créditos de los próximos ${MONTHS_AHEAD} meses`,
                table: buildPivot(aheadFacts, {
                  rows: ['payment'],
                  column: 'time',
                  measure: 'expense',
                  grain: 'month',
                  range: aheadRange,
                }),
                rowTitle: 'Tarjeta o crédito',
                columnBy: 'time',
                measure: 'expense',
                grain: 'month',
                labels: aheadLabels,
                currency,
              }),
            },
          ]
        : []),
    ],
    notes: [
      ...unconvertedNotes(data.unconverted),
      'Las cuotas y créditos incluyen lo que pagas por familiares o amigos.',
    ],
  };
}

export function monthlyReportMail(
  summary: MonthlySummary,
  currency: string,
  displayName: string,
  unsubscribeUrl: string,
  /** Un aviso de temporada, antes de la despedida. */
  note?: string,
): { subject: string; html: string } {
  const month = summary.label.toLowerCase();
  const change =
    summary.change === null || Math.abs(summary.change) < 1
      ? ''
      : ` Gastaste ${Math.round(Math.abs(summary.change))} % ${summary.change > 0 ? 'más' : 'menos'} que el mes anterior.`;
  return {
    subject: `Tu reporte de ${month}`,
    html: mailLayout({
      greeting: `Hola ${displayName.trim() || 'de nuevo'}:`,
      intro: `Así cerró ${month}.${change}`,
      rows: [
        { label: 'Ingresos', value: money(summary.income, currency) },
        { label: 'Gastos propios', value: money(summary.own, currency) },
        { label: 'Balance', value: money(summary.balance, currency), strong: true },
        { label: 'Gastos para familiares o amigos', value: money(summary.family, currency) },
        { label: 'Te deben', value: money(summary.receivable, currency) },
        { label: 'Cuotas del mes que empieza', value: money(summary.committed, currency) },
      ],
      note,
      closing: 'En el PDF adjunto está el detalle por fuente y categoría.',
      footer: `Recibes este reporte una vez al mes. Puedes apagarlo en Configuración → Correos automáticos o <a href="${escapeHtml(unsubscribeUrl)}">dejar de recibirlo aquí</a>.`,
    }),
  };
}

function receivables({ loans, currency, month }: MonthlyReportInput) {
  return groupByPerson(loans)
    .flatMap((person) => {
      const own = buildStatement(person.name, person.loans, month.to).currencies.find(
        (c) => c.currency === currency,
      );
      return own && (own.pending > 0 || own.month.paid > 0)
        ? [
            {
              person: person.name,
              pending: own.pending,
              overdue: own.overdue,
              paid: own.month.paid,
            },
          ]
        : [];
    })
    .sort((a, b) => b.pending - a.pending);
}

function commitmentsOf({ commitments, currency }: MonthlyReportInput): readonly Fact[] {
  return commitments.find((group) => group.currency === currency)?.facts ?? [];
}

const dayBefore = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

function nextMonths(month: DateRange, count: number): DateRange {
  const from = shiftPeriod(month.from, 'month', 1);
  return { from, to: dayBefore(shiftPeriod(from, 'month', count)) };
}
