'use client';

import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  aggregate,
  buildPivot,
  factsBehind,
  factsInRange,
  filterFacts,
  measureValue,
  selectionLabel,
  type DebtScope,
  type Fact,
  type FactDimension,
  type PivotConfig,
} from '@flowfinance/shared/utils';
import { Card, CardContent, cn } from '@flowfinance/ui';
import { ExportButton } from '@/components/export-button';
import { scopeHref } from '@/lib/debts/scope';
import { TERMS_LABELS } from '@/lib/installments/terms';
import { unconvertedNotes } from '@/lib/dashboard/panel/facts';
import {
  DIMENSION_LABELS,
  PANEL_SCOPES,
  countFilters,
  initialState,
  usefulDimensions,
} from '@/lib/dashboard/panel/state';
import {
  breakdownChart,
  factsReportTable,
  filterLines,
  pivotReportTable,
} from '@/lib/reports/pivot-report';
import type { Report } from '@/lib/reports/types';
import type { SavedView } from '@/lib/saved-views/load';
import { IconButton, PairPicker, PeriodNav, PeriodUnits, ScopeControl } from './controls';
import { FilterSheet } from './filter-sheet';
import { MovementsSheet } from './movements-sheet';
import { PeriodSheet } from './period-sheet';
import { SavedViews } from './saved-views';
import { SummaryTable } from './summary-table';
import { usePanel, type PanelSource } from './use-panel';

/** Los gastos por dos variables a la vez: con qué se pagó y en qué categoría, o al revés. */
export function ExpensesReport({
  scope,
  views,
  ...source
}: PanelSource & { scope: DebtScope; views: SavedView[] }) {
  const { currency, today } = source;
  const {
    state,
    setState,
    update,
    data,
    scoped,
    grain,
    comparison,
    money,
    loading,
    incomplete,
    retry,
  } = usePanel(
    source,
    { ...initialState(today), scope, groupBy: 'payment', detailBy: 'category' },
    scopeHref('?ver=resumen', scope).slice(1),
  );
  const [sheet, setSheet] = useState<'filters' | 'period' | null>(null);
  const [movements, setMovements] = useState<{ title: string; facts: Fact[] } | null>(null);
  const { labels } = data;

  const view = useMemo(() => {
    const expenses = scoped.filter((fact) => fact.flow === 'expense');
    const filtered = filterFacts(expenses, state.filters);
    return {
      unfiltered: factsInRange(expenses, state.period),
      facts: factsInRange(filtered, state.period),
      before: aggregate(factsInRange(filtered, comparison.previous)),
    };
  }, [scoped, state.period, state.filters, comparison]);

  const dimensions = usefulDimensions(labels, state.scope).filter((d) => d !== 'flow');
  const options = dimensions.map((value) => ({ value, label: DIMENSION_LABELS[value] }));
  // Siempre hay dos niveles; si el segundo dejó de servir (ya no hay personas que separar), se usa otro.
  const first = state.groupBy;
  const second =
    state.detailBy && state.detailBy !== 'time' && state.detailBy !== first
      ? state.detailBy
      : first === 'category'
        ? 'payment'
        : 'category';

  const config: PivotConfig = {
    rows: [first, second],
    column: null,
    measure: 'expense',
    grain,
    range: state.period,
  };
  const table = buildPivot(view.facts, config);
  const total = measureValue(table.total, 'expense');
  const zeroRate = view.facts.filter((fact) => fact.terms === 'zero_rate');
  const title = `Gastos por ${DIMENSION_LABELS[first].toLowerCase()} y ${DIMENSION_LABELS[second].toLowerCase()}`;
  const hasFilters = countFilters(state.filters) > 0;
  const hasFamily = Object.keys(labels.person).length > 1;

  const buildReport = (): Report => ({
    title,
    fileName: `gastos-${selectionLabel(state.period)}`,
    subtitle: [
      selectionLabel(state.period),
      hasFamily ? PANEL_SCOPES.find((s) => s.value === state.scope)?.label : undefined,
    ]
      .filter(Boolean)
      .join(' · '),
    filters: filterLines(state.filters, labels, dimensions),
    kpis: [
      { label: 'Total de gastos', value: total, type: 'money', currency },
      { label: 'Movimientos', value: view.facts.length, type: 'count' },
      ...(zeroRate.length > 0
        ? [
            {
              label: 'Compras a tasa cero',
              value: measureValue(aggregate(zeroRate), 'expense'),
              type: 'money' as const,
              currency,
            },
          ]
        : []),
    ],
    charts: [breakdownChart(view.facts, first, 'expense', labels, currency)],
    tables: [
      pivotReportTable({
        title: 'Resumen',
        table,
        rowTitle: `${DIMENSION_LABELS[first]} y ${DIMENSION_LABELS[second].toLowerCase()}`,
        columnBy: null,
        measure: 'expense',
        grain,
        labels,
        currency,
      }),
      factsReportTable('Movimientos', view.facts, labels, currency),
    ],
    notes: unconvertedNotes(data.unconverted),
  });

  return (
    <section aria-label={title} className="panel space-y-4">
      <PeriodNav
        period={state.period}
        today={today}
        loading={loading}
        onChange={(period) => update({ period })}
        onPick={() => setSheet('period')}
      >
        <IconButton
          label={hasFilters ? `Filtros (${countFilters(state.filters)} activos)` : 'Filtros'}
          onClick={() => setSheet('filters')}
          className={cn('border border-border', hasFilters && 'border-primary text-primary')}
        >
          <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      </PeriodNav>
      <div className="flex items-start gap-2">
        <PeriodUnits
          period={state.period}
          today={today}
          onChange={(period) => update({ period })}
          onCustom={() => setSheet('period')}
        />
        <ExportButton report={buildReport} />
      </div>
      <SavedViews
        screen="expenses"
        initialViews={views}
        state={state}
        base={{ ...initialState(today), groupBy: 'payment', detailBy: 'category' }}
        today={today}
        onApply={setState}
      />
      {(hasFamily || state.scope !== 'all') && (
        <ScopeControl value={state.scope} onChange={(value) => update({ scope: value })} />
      )}
      {incomplete && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ff-yellow/25 bg-ff-yellow/10 px-4 py-3 text-sm">
          No se pudieron cargar los gastos de esas fechas.
          <button type="button" className="font-medium underline" onClick={retry}>
            Reintentar
          </button>
        </p>
      )}

      <Card
        aria-busy={loading}
        className={cn('transition-opacity', loading && 'pointer-events-none opacity-50')}
      >
        <CardContent className="space-y-4 py-4">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <p className="text-xs text-muted-foreground">Total de gastos</p>
              <p className="font-mono text-2xl font-medium">{money.full(total)}</p>
              <p className="text-xs text-muted-foreground">
                {comparison.partial ? 'Mismos días del período anterior: ' : 'Período anterior: '}
                <span className="font-mono">
                  {money.full(measureValue(view.before, 'expense'))}
                </span>
              </p>
            </div>
            {zeroRate.length > 0 && (
              <button
                type="button"
                onClick={() => setMovements({ title: TERMS_LABELS.zero_rate, facts: zeroRate })}
                className="rounded-lg border border-border px-3 py-2 text-left hover:bg-muted"
              >
                <span className="block text-xs text-muted-foreground">Compras a tasa cero</span>
                <span className="block font-mono text-sm font-medium">
                  {money.full(measureValue(aggregate(zeroRate), 'expense'))} · {zeroRate.length}{' '}
                  {zeroRate.length === 1 ? 'compra' : 'compras'}
                </span>
              </button>
            )}
          </div>
          <PairPicker
            options={options}
            first={first}
            second={second}
            onChange={(groupBy: FactDimension, detailBy: FactDimension) =>
              update({ groupBy, detailBy })
            }
          />
          <SummaryTable
            key={`${first}-${second}`}
            table={table}
            columnBy={null}
            measure="expense"
            grain={grain}
            labels={labels}
            rowTitle={DIMENSION_LABELS[first]}
            format={money.full}
            onOpen={(path, column, name) =>
              setMovements({
                title: name,
                facts: factsBehind(view.facts, config, table.columns, path, column),
              })
            }
          />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Una compra en cuotas cuenta completa en la fecha en que se hizo. Incluye intereses y
        comisiones, y resta los reembolsos, igual que el panel del inicio.
        {unconvertedNotes(data.unconverted).map((note) => ` ${note}`)}
      </p>

      <FilterSheet
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        dimensions={dimensions}
        facts={view.unfiltered}
        labels={labels}
        filters={state.filters}
        resultCount={view.facts.length}
        format={money.whole}
        onChange={(filters) => update({ filters })}
      />
      {sheet === 'period' && (
        <PeriodSheet
          period={state.period}
          today={today}
          onClose={() => setSheet(null)}
          onChange={(period) => update({ period, grain: null })}
        />
      )}
      {movements && (
        <MovementsSheet
          title={movements.title}
          facts={movements.facts}
          labels={labels}
          format={money.full}
          onClose={() => setMovements(null)}
        />
      )}
    </section>
  );
}
