'use client';

import { useState } from 'react';
import {
  aggregate,
  buildPivot,
  factsBehind,
  groupFacts,
  measureValue,
  scopedAmount,
  type DebtScope,
  type Fact,
  type PivotConfig,
} from '@flowfinance/shared/utils';
import { Card, CardContent } from '@flowfinance/ui';
import { ExportButton } from '@/components/export-button';
import { ChipRow } from '@/components/panel/chips';
import { ScopeControl } from '@/components/panel/controls';
import { MovementsSheet } from '@/components/panel/movements-sheet';
import { SummaryTable } from '@/components/panel/summary-table';
import { TrendChart } from '@/components/panel/trend-chart';
import { INTEREST_MONTHS, shareSplit, type InterestData } from '@/lib/commitments/facts';
import { emptyLabels } from '@/lib/dashboard/panel/facts';
import { PANEL_SCOPES, scopeFacts } from '@/lib/dashboard/panel/state';
import {
  breakdownChart,
  factsReportTable,
  pivotReportTable,
  trendReportChart,
} from '@/lib/reports/pivot-report';
import { tableWithTotals } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + Math.round(value * 100), 0) / 100;

/** Cuánto cuestan los intereses de cada tarjeta y crédito, y cuánto se ahorró comprando a tasa cero. */
export function InterestReport({ data, today }: { data: InterestData; today: string }) {
  const currencies = [
    ...new Set([
      ...data.paid.map((g) => g.currency),
      ...data.upcoming.filter((g) => g.interest.length > 0).map((g) => g.currency),
      ...data.savings.map((s) => s.currency),
    ]),
  ];
  const [currency, setCurrency] = useState(currencies[0] ?? 'USD');
  const [scope, setScope] = useState<DebtScope>('all');
  const [detail, setDetail] = useState<{ title: string; facts: Fact[] } | null>(null);

  const paidGroup = data.paid.find((g) => g.currency === currency);
  const upcoming = data.upcoming.find((g) => g.currency === currency);
  const labels = paidGroup?.labels ?? upcoming?.labels ?? emptyLabels();
  const paid = scopeFacts(paidGroup?.facts ?? [], scope);
  const coming = scopeFacts(upcoming?.interest ?? [], scope);
  const savings = data.savings
    .filter((s) => s.currency === currency)
    .map((s) => ({
      ...s,
      amount: scopedAmount(shareSplit(s.amount, s.people), scope),
      saving: scopedAmount(shareSplit(s.saving, s.people), scope),
    }))
    .filter((s) => s.amount > 0);
  const hasFamily =
    data.savings.some((s) => s.people.length > 0) ||
    [...data.paid, ...data.upcoming].some((g) => Object.keys(g.labels.person).length > 1);

  const range = { from: data.from, to: today };
  const config: PivotConfig = {
    rows: ['payment', 'merchant'],
    column: null,
    measure: 'expense',
    grain: 'month',
    range,
  };
  const table = buildPivot(paid, config);
  const paidTotal = measureValue(table.total, 'expense');
  const comingTotal = measureValue(aggregate(coming), 'expense');
  const savedTotal = sum(savings.map((s) => s.saving));
  const comingBySource = groupFacts(coming, 'payment', 'expense').map((g) => ({
    key: g.key,
    label: upcoming?.labels.payment[g.key] ?? '',
    value: measureValue(g.total, 'expense'),
  }));

  const format = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const notes = [
    'Lo que falta supone que sigues pagando lo mismo cada mes y que las tasas no cambian. El interés por no pagar completo el saldo de una tarjeta no se puede predecir y no está incluido.',
    ...(savings.length > 0
      ? [
          'El ahorro a tasa cero compara cada compra con financiarla al mismo plazo con la tasa que registraste en esa tarjeta. Es una estimación.',
        ]
      : []),
    ...(data.savingsUnknown > 0
      ? [
          `${data.savingsUnknown} ${data.savingsUnknown === 1 ? 'compra a tasa cero no tiene' : 'compras a tasa cero no tienen'} ahorro calculado: su tarjeta no tiene tasa de interés registrada.`,
        ]
      : []),
  ];

  const buildReport = (): Report => {
    const summary = pivotReportTable({
      title: `Pagado en los últimos ${INTEREST_MONTHS} meses`,
      table,
      rowTitle: 'Fuente y compra o crédito',
      columnBy: null,
      measure: 'expense',
      grain: 'month',
      labels,
      currency,
    });
    return {
      title: 'Costo de los intereses',
      fileName: 'intereses',
      subtitle: [
        `Últimos ${INTEREST_MONTHS} meses`,
        hasFamily ? PANEL_SCOPES.find((s) => s.value === scope)?.label : undefined,
      ]
        .filter(Boolean)
        .join(' · '),
      kpis: [
        { label: 'Intereses pagados', value: paidTotal, type: 'money', currency },
        { label: 'Intereses por pagar', value: comingTotal, type: 'money', currency },
        { label: 'Ahorro a tasa cero', value: savedTotal, type: 'money', currency },
      ],
      charts:
        paid.length > 0
          ? [
              {
                ...trendReportChart(paid, range, 'month', 'expense', currency),
                title: 'Intereses pagados por mes',
              },
              {
                ...breakdownChart(paid, 'payment', 'expense', labels, currency),
                title: 'Intereses pagados por fuente',
              },
            ]
          : [],
      tables: [
        ...(paid.length > 0
          ? [
              {
                ...summary,
                columns: summary.columns.map((c) =>
                  c.type === 'money' ? { ...c, label: 'Intereses' } : c,
                ),
              },
            ]
          : []),
        ...(comingBySource.length > 0
          ? [
              tableWithTotals(
                {
                  title: 'Por pagar en lo que ya debes',
                  currency,
                  columns: [
                    { label: 'Fuente', type: 'text' },
                    { label: 'Intereses', type: 'money' },
                  ],
                  rows: comingBySource.map((g) => ({ cells: [g.label, g.value] })),
                },
                [1],
              ),
            ]
          : []),
        ...(savings.length > 0
          ? [
              tableWithTotals(
                {
                  title: 'Ahorro en compras a tasa cero',
                  currency,
                  columns: [
                    { label: 'Compra', type: 'text' },
                    { label: 'Tarjeta', type: 'text' },
                    { label: 'Cuotas', type: 'count' },
                    { label: 'Monto', type: 'money' },
                    { label: 'Ahorro', type: 'money' },
                  ],
                  rows: savings.map((s) => ({
                    cells: [s.name, s.card, s.count, s.amount, s.saving],
                  })),
                },
                [3, 4],
              ),
            ]
          : []),
        ...(paid.length > 0 ? [factsReportTable('Intereses', paid, labels, currency)] : []),
      ],
      notes,
    };
  };

  if (currencies.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
        No has pagado intereses en los últimos {INTEREST_MONTHS} meses ni tienes compras a cuotas.
      </p>
    );
  }

  return (
    <section aria-label="Costo de los intereses" className="panel space-y-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {hasFamily && <ScopeControl value={scope} onChange={setScope} />}
        </div>
        <ExportButton report={buildReport} />
      </div>
      {currencies.length > 1 && (
        <ChipRow
          label="Moneda"
          options={currencies.map((value) => ({ value, label: value }))}
          value={currency}
          onChange={setCurrency}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Figure
          label={`Pagado en ${INTEREST_MONTHS} meses`}
          value={format(paidTotal)}
          help="Tarjetas y créditos"
        />
        <Figure label="Por pagar" value={format(comingTotal)} help="En lo que ya debes" />
        <Figure
          label="Ahorrado con tasa cero"
          value={format(savedTotal)}
          help={`${savings.length} ${savings.length === 1 ? 'compra' : 'compras'} · estimado`}
          good
        />
      </div>

      <Card>
        <CardContent className="space-y-4 py-4">
          <h2 className="text-sm font-medium">Intereses pagados por mes</h2>
          <TrendChart
            key={`${currency}-${scope}`}
            facts={paid}
            period={{ ...range, unit: 'custom' }}
            grain="month"
            measure="expense"
            format={format}
            formatAxis={(n) => n.toLocaleString('es-SV')}
          />
          {paid.length > 0 && (
            <SummaryTable
              key={`t-${currency}-${scope}`}
              table={table}
              columnBy={null}
              measure="expense"
              grain="month"
              labels={labels}
              rowTitle="Fuente utilizada"
              format={format}
              onOpen={(path, column, title) =>
                setDetail({ title, facts: factsBehind(paid, config, table.columns, path, column) })
              }
            />
          )}
        </CardContent>
      </Card>

      {comingBySource.length > 0 && (
        <List
          title="Por pagar en lo que ya debes"
          rows={comingBySource.map((g) => ({
            key: g.key,
            title: g.label,
            detail: 'Si sigues pagando lo mismo',
            amount: format(g.value),
          }))}
        />
      )}
      {savings.length > 0 && (
        <List
          title="Ahorro en compras a tasa cero"
          rows={savings.map((s) => ({
            key: s.id,
            title: s.name,
            detail: `${s.card} · ${format(s.amount)} en ${s.count} cuotas`,
            amount: format(s.saving),
          }))}
        />
      )}
      {notes.map((note) => (
        <p key={note} className="text-xs text-muted-foreground">
          {note}
        </p>
      ))}
      {detail && (
        <MovementsSheet
          title={detail.title}
          facts={detail.facts}
          labels={labels}
          format={format}
          noun={['interés', 'intereses']}
          onClose={() => setDetail(null)}
        />
      )}
    </section>
  );
}

function Figure({
  label,
  value,
  help,
  good = false,
}: {
  label: string;
  value: string;
  help: string;
  good?: boolean;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`font-mono text-xl font-medium ${good ? 'text-ff-green' : ''}`}>{value}</p>
        <p className="text-xs text-muted-foreground">{help}</p>
      </CardContent>
    </Card>
  );
}

function List({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; title: string; detail: string; amount: string }[];
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <h2 className="mb-1 text-sm font-medium">{title}</h2>
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{row.title}</span>
                <span className="block text-xs text-muted-foreground">{row.detail}</span>
              </span>
              <span className="shrink-0 font-mono">{row.amount}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
