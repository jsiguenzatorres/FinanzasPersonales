'use client';

import { useState } from 'react';
import {
  buildPivot,
  factsBehind,
  measureValue,
  type Fact,
  type FactDimension,
  type PivotConfig,
} from '@flowfinance/shared/utils';
import { Card, CardContent } from '@flowfinance/ui';
import { ExportButton } from '@/components/export-button';
import { hasInstallments } from '@/lib/installments/terms';
import { DIMENSION_LABELS } from '@/lib/dashboard/panel/state';
import type { LoanFacts, LoanMeasure } from '@/lib/loans/loan-facts';
import { breakdownChart, factsReportTable, pivotReportTable } from '@/lib/reports/pivot-report';
import type { Report } from '@/lib/reports/types';
import { ChipRow } from './chips';
import { PairPicker, SegmentedControl } from './controls';
import { MovementsSheet } from './movements-sheet';
import { SummaryTable } from './summary-table';

const MEASURES: readonly { value: LoanMeasure; label: string }[] = [
  { value: 'pending', label: 'Por cobrar' },
  { value: 'lent', label: 'Prestado' },
];
/** Hoy no se agrupa por tiempo, pero la tabla pide un rango. */
const RANGE = { from: '1900-01-01', to: '2999-12-31' };

/** Lo prestado a familiares y amigos por dos variables a la vez: de dónde salió y en qué se usó, o al revés. */
export function LoansReport({ groups }: { groups: ({ currency: string } & LoanFacts)[] }) {
  const [currency, setCurrency] = useState(groups[0]!.currency);
  const [measure, setMeasure] = useState<LoanMeasure>(
    groups[0]!.pending.length > 0 ? 'pending' : 'lent',
  );
  const [[first, second], setPair] = useState<[FactDimension, FactDimension]>([
    'payment',
    'category',
  ]);
  const [detail, setDetail] = useState<{ title: string; facts: Fact[] } | null>(null);

  const group = groups.find((g) => g.currency === currency) ?? groups[0]!;
  const { labels } = group;
  const facts = group[measure];
  const dimensions: FactDimension[] = [
    'payment',
    'category',
    'person',
    ...(hasInstallments(Object.keys(labels.terms)) ? (['terms'] as const) : []),
  ];
  const config: PivotConfig = {
    rows: [first, second],
    column: null,
    measure: 'expense',
    grain: 'month',
    range: RANGE,
  };
  const table = buildPivot(facts, config);
  const total = measureValue(table.total, 'expense');
  const format = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const measureLabel = MEASURES.find((m) => m.value === measure)!.label;

  const buildReport = (): Report => ({
    title: `Préstamos por ${DIMENSION_LABELS[first].toLowerCase()} y ${DIMENSION_LABELS[second].toLowerCase()}`,
    fileName: `prestamos-${measureLabel}`,
    subtitle:
      measure === 'pending'
        ? 'Lo que falta por cobrar'
        : 'Todo lo prestado, también lo que ya te pagaron',
    kpis: [
      { label: measureLabel, value: total, type: 'money', currency },
      { label: 'Préstamos', value: facts.length, type: 'count' },
    ],
    charts: [
      {
        ...breakdownChart(facts, first, 'expense', labels, currency),
        title: `${measureLabel} por ${DIMENSION_LABELS[first].toLowerCase()}`,
      },
    ],
    tables: [
      {
        ...pivotReportTable({
          title: 'Resumen',
          table,
          rowTitle: `${DIMENSION_LABELS[first]} y ${DIMENSION_LABELS[second].toLowerCase()}`,
          columnBy: null,
          measure: 'expense',
          grain: 'month',
          labels,
          currency,
        }),
      },
      factsReportTable('Préstamos', facts, labels, currency),
    ].map((t) => ({
      ...t,
      columns: t.columns.map((c) => (c.type === 'money' ? { ...c, label: measureLabel } : c)),
    })),
  });

  return (
    <section aria-label="Resumen de préstamos" className="panel space-y-4">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SegmentedControl
            label="Qué se suma"
            options={MEASURES}
            value={measure}
            onChange={setMeasure}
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
      <Card>
        <CardContent className="space-y-4 py-4">
          <div>
            <p className="text-xs text-muted-foreground">
              {measure === 'pending' ? 'Falta por cobrar' : 'Prestado, incluido lo ya pagado'}
            </p>
            <p className="font-mono text-2xl font-medium">{format(total)}</p>
          </div>
          <PairPicker
            options={dimensions.map((value) => ({ value, label: DIMENSION_LABELS[value] }))}
            first={first}
            second={second}
            onChange={(a, b) => setPair([a, b])}
          />
          <SummaryTable
            key={`${currency}-${first}-${second}`}
            table={table}
            columnBy={null}
            measure="expense"
            grain="month"
            labels={labels}
            rowTitle={DIMENSION_LABELS[first]}
            format={format}
            onOpen={(path, column, title) =>
              setDetail({ title, facts: factsBehind(facts, config, table.columns, path, column) })
            }
          />
        </CardContent>
      </Card>
      {detail && (
        <MovementsSheet
          title={detail.title}
          facts={detail.facts}
          labels={labels}
          format={format}
          noun={['préstamo', 'préstamos']}
          onClose={() => setDetail(null)}
        />
      )}
    </section>
  );
}
