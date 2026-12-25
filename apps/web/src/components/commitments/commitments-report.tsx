'use client';

import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import {
  addDays,
  aggregate,
  buildPivot,
  factsBehind,
  factsInRange,
  measureValue,
  periodLongLabel,
  periodStart,
  shiftPeriod,
  type DebtScope,
  type Fact,
  type FactDimension,
  type PivotConfig,
} from '@flowfinance/shared/utils';
import { Card, CardContent } from '@flowfinance/ui';
import { ExportButton } from '@/components/export-button';
import { ChipRow } from '@/components/panel/chips';
import { PairPicker, ScopeControl, SegmentedControl } from '@/components/panel/controls';
import { MovementsSheet } from '@/components/panel/movements-sheet';
import { SummaryTable } from '@/components/panel/summary-table';
import { TrendChart } from '@/components/panel/trend-chart';
import type { CommitmentGroup } from '@/lib/commitments/facts';
import { releases } from '@/lib/commitments/releases';
import { hasInstallments } from '@/lib/installments/terms';
import { DIMENSION_LABELS, PANEL_SCOPES, scopeFacts } from '@/lib/dashboard/panel/state';
import {
  breakdownChart,
  factsReportTable,
  pivotReportTable,
  trendReportChart,
} from '@/lib/reports/pivot-report';
import type { Report } from '@/lib/reports/types';

const HORIZONS = [
  { value: '6', label: '6 meses' },
  { value: '12', label: '12 meses' },
  { value: 'all', label: 'Todo' },
] as const;
type Horizon = (typeof HORIZONS)[number]['value'];

const LABELS: Partial<Record<FactDimension, string>> = {
  ...DIMENSION_LABELS,
  category: 'Tarjeta o crédito',
  merchant: 'Compra o crédito',
};
/** Con más meses que estos se suma por año, para que el gráfico se pueda leer en el celular. */
const MAX_MONTHS_IN_CHART = 24;

/** Cuánto de los próximos meses ya está gastado y cuándo se libera. */
export function CommitmentsReport({ groups, today }: { groups: CommitmentGroup[]; today: string }) {
  const [currency, setCurrency] = useState(groups[0]!.currency);
  const [scope, setScope] = useState<DebtScope>('all');
  const [horizon, setHorizon] = useState<Horizon>('12');
  const [[first, second], setPair] = useState<[FactDimension, FactDimension]>([
    'payment',
    'merchant',
  ]);
  const [detail, setDetail] = useState<{ title: string; facts: Fact[] } | null>(null);

  const group = groups.find((g) => g.currency === currency) ?? groups[0]!;
  const { labels } = group;
  const hasFamily = Object.keys(labels.person).length > 1;
  const scoped = scopeFacts(group.facts, scope);
  const month = periodStart(today, 'month');
  const lastDate = scoped.reduce((max, fact) => (fact.date > max ? fact.date : max), today);
  const end =
    horizon === 'all'
      ? periodStart(lastDate, 'month')
      : shiftPeriod(month, 'month', Number(horizon) - 1);
  const range = { from: month, to: addDays(shiftPeriod(end, 'month', 1), -1) };
  const months =
    (Number(end.slice(0, 4)) - Number(month.slice(0, 4))) * 12 +
    Number(end.slice(5, 7)) -
    Number(month.slice(5, 7)) +
    1;
  const grain = months > MAX_MONTHS_IN_CHART ? 'year' : 'month';
  const facts = factsInRange(scoped, range);
  const next = shiftPeriod(month, 'month', 1);
  const sumOf = (start: string) =>
    measureValue(
      aggregate(
        factsInRange(scoped, { from: start, to: addDays(shiftPeriod(start, 'month', 1), -1) }),
      ),
      'expense',
    );

  const dimensions: FactDimension[] = [
    'payment',
    'merchant',
    'category',
    ...(hasFamily && scope !== 'own' ? (['person'] as const) : []),
    ...(hasInstallments(Object.keys(labels.terms)) ? (['terms'] as const) : []),
  ];
  const usable = (dimension: FactDimension, other: FactDimension) =>
    dimensions.includes(dimension) ? dimension : dimensions.find((d) => d !== other)!;
  const rows: [FactDimension, FactDimension] = [usable(first, second), second];
  rows[1] = usable(second, rows[0]);
  const config: PivotConfig = { rows, column: null, measure: 'expense', grain, range };
  const table = buildPivot(facts, config);
  const total = measureValue(table.total, 'expense');
  const freed = releases(scoped);

  const format = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const axis = (n: number) =>
    n >= 10_000
      ? new Intl.NumberFormat('es-SV', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
      : n.toLocaleString('es-SV');
  const horizonLabel =
    horizon === 'all'
      ? `Hasta ${periodLongLabel(end, 'month').toLowerCase()}`
      : `Próximos ${horizon} meses`;
  const rowTitle = `${LABELS[rows[0]]} y ${LABELS[rows[1]]!.toLowerCase()}`;
  const notes = [
    'Incluye las cuotas de tarjeta que el banco aún no factura y las mensualidades de tus créditos si sigues pagando lo mismo. No incluye el saldo de compras de un solo pago.',
    ...(group.withoutPayment.length > 0
      ? [`Sin mensualidad anotada, no entran: ${group.withoutPayment.join(', ')}.`]
      : []),
    ...(group.endless.length > 0
      ? [
          `Con la mensualidad anotada no se terminan de pagar en 10 años: ${group.endless.join(', ')}.`,
        ]
      : []),
  ];

  const buildReport = (): Report => {
    const rename = <T extends { columns: { label: string; type: string }[] }>(t: T): T => ({
      ...t,
      columns: t.columns.map((c) => (c.type === 'money' ? { ...c, label: 'Comprometido' } : c)),
    });
    return {
      title: 'Cuotas comprometidas por mes',
      fileName: 'cuotas-comprometidas',
      subtitle: [
        horizonLabel,
        hasFamily ? PANEL_SCOPES.find((s) => s.value === scope)?.label : undefined,
      ]
        .filter(Boolean)
        .join(' · '),
      kpis: [
        { label: 'Falta este mes', value: sumOf(month), type: 'money', currency },
        { label: periodLongLabel(next, 'month'), value: sumOf(next), type: 'money', currency },
        { label: horizonLabel, value: total, type: 'money', currency },
      ],
      charts: [
        { ...trendReportChart(facts, range, grain, 'expense', currency), title: 'Comprometido' },
        {
          ...breakdownChart(facts, rows[0], 'expense', labels, currency),
          title: `Comprometido por ${LABELS[rows[0]]!.toLowerCase()}`,
        },
      ],
      tables: [
        rename(
          pivotReportTable({
            title: 'Resumen',
            table,
            rowTitle,
            columnBy: null,
            measure: 'expense',
            grain,
            labels,
            currency,
          }),
        ),
        {
          title: 'Cuándo se libera',
          currency,
          columns: [
            { label: 'Último pago', type: 'date' },
            { label: 'Compra o crédito', type: 'text' },
            { label: 'Se libera al mes', type: 'money' },
          ],
          rows: freed.map((r) => ({
            cells: [r.date, labels.merchant[r.merchant] ?? '', r.amount],
          })),
        },
        factsReportTable('Pagos', facts, labels, currency),
      ],
      notes,
    };
  };

  return (
    <section aria-label="Cuotas comprometidas" className="panel space-y-4">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SegmentedControl
            label="Hasta cuándo"
            options={HORIZONS}
            value={horizon}
            onChange={setHorizon}
          />
        </div>
        <ExportButton report={buildReport} />
      </div>
      {groups.length > 1 && (
        <ChipRow
          label="Moneda"
          options={groups.map((g) => ({ value: g.currency, label: g.currency }))}
          value={currency}
          onChange={setCurrency}
        />
      )}
      {hasFamily && <ScopeControl value={scope} onChange={setScope} />}

      <Card>
        <CardContent className="space-y-4 py-4">
          <div>
            <p className="text-xs text-muted-foreground">
              Ya comprometido en {periodLongLabel(next, 'month').toLowerCase()}
            </p>
            <p className="font-mono text-2xl font-medium">{format(sumOf(next))}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Falta este mes{' '}
              <span className="font-mono text-foreground">{format(sumOf(month))}</span> ·{' '}
              {horizonLabel.toLowerCase()}{' '}
              <span className="font-mono text-foreground">{format(total)}</span>
            </p>
          </div>
          <TrendChart
            key={`${currency}-${horizon}-${scope}`}
            facts={facts}
            period={{ ...range, unit: 'custom' }}
            grain={grain}
            measure="expense"
            format={format}
            formatAxis={axis}
          />
        </CardContent>
      </Card>

      {freed.length > 0 && (
        <Card>
          <CardContent className="py-4">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-medium">
              <CalendarCheck className="h-4 w-4 text-ff-green" aria-hidden="true" />
              Cuándo se libera
            </h2>
            <ul className="divide-y divide-border">
              {freed.map((r) => (
                <li
                  key={r.merchant}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{labels.merchant[r.merchant]}</span>
                    <span className="block text-xs text-muted-foreground">
                      Último pago en{' '}
                      {periodLongLabel(periodStart(r.date, 'month'), 'month').toLowerCase()}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono">{format(r.amount)}</span>
                    <span className="block text-xs text-muted-foreground">al mes</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-4 py-4">
          <PairPicker
            options={dimensions.map((value) => ({ value, label: LABELS[value]! }))}
            first={rows[0]}
            second={rows[1]}
            onChange={(a, b) => setPair([a, b])}
          />
          <SummaryTable
            key={`${currency}-${rows.join('-')}`}
            table={table}
            columnBy={null}
            measure="expense"
            grain={grain}
            labels={labels}
            rowTitle={LABELS[rows[0]]!}
            format={format}
            onOpen={(path, column, title) =>
              setDetail({ title, facts: factsBehind(facts, config, table.columns, path, column) })
            }
          />
        </CardContent>
      </Card>
      {notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {detail && (
        <MovementsSheet
          title={detail.title}
          facts={[...detail.facts].sort((a, b) => a.date.localeCompare(b.date))}
          labels={labels}
          format={format}
          noun={['pago', 'pagos']}
          onClose={() => setDetail(null)}
        />
      )}
    </section>
  );
}
