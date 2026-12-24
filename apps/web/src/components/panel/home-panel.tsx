'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Info,
  Loader2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  FACT_DIMENSIONS,
  TIME_GRAIN_LABELS,
  aggregate,
  availableGrains,
  buildPivot,
  comparisonRanges,
  factsBehind,
  factsInRange,
  filterFacts,
  groupFacts,
  measureValue,
  movePeriod,
  percentChange,
  periodOf,
  selectionLabel,
  type DebtScope,
  type Fact,
  type FactDimension,
  type PivotConfig,
  type PivotDimension,
  type PivotMeasure,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { Card, CardContent, cn } from '@flowfinance/ui';
import { AnimatedNumber } from '@/components/animated-number';
import { loadPanelDataAction } from '@/lib/dashboard/panel/actions';
import { mergePanelData, type PanelData } from '@/lib/dashboard/panel/facts';
import { buildInsights, type InsightTone } from '@/lib/dashboard/panel/insights';
import {
  DIMENSION_LABELS,
  GROUP_DIMENSIONS,
  MEASURE_LABELS,
  PANEL_SCOPES,
  PERIOD_UNITS,
  countFilters,
  effectiveGrain,
  normalize,
  parseState,
  scopeFacts,
  serializeState,
  toggleFilter,
  withScope,
  type PanelState,
} from '@/lib/dashboard/panel/state';
import { BreakdownChart } from './breakdown-chart';
import { ChipRow } from './chips';
import { Delta } from './delta';
import { FilterSheet } from './filter-sheet';
import { MovementsSheet } from './movements-sheet';
import { PeriodSheet } from './period-sheet';
import { SummaryTable } from './summary-table';
import { TrendChart } from './trend-chart';

const INSIGHT_ICON: Record<InsightTone, { icon: typeof Info; className: string }> = {
  good: { icon: CircleCheck, className: 'text-ff-green' },
  warning: { icon: AlertTriangle, className: 'text-ff-yellow' },
  neutral: { icon: Info, className: 'text-muted-foreground' },
};

const UNIT_OPTIONS = [
  ...PERIOD_UNITS.map((unit) => ({ value: unit as string, label: TIME_GRAIN_LABELS[unit] })),
  { value: 'custom', label: 'Fechas' },
];

export function HomePanel({
  initialData,
  loadedFrom,
  currency,
  today,
  initialQuery,
}: {
  initialData: PanelData;
  /** Desde qué fecha vienen cargados los movimientos; más atrás se piden al navegar. */
  loadedFrom: string;
  currency: string;
  today: string;
  initialQuery: string;
}) {
  const [state, setState] = useState<PanelState>(() =>
    parseState(new URLSearchParams(initialQuery), today),
  );
  const [data, setData] = useState(initialData);
  const [from, setFrom] = useState(loadedFrom);
  const [failedFrom, setFailedFrom] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'filters' | 'period' | null>(null);
  const [movements, setMovements] = useState<{ title: string; facts: Fact[] } | null>(null);

  const update = (change: Partial<PanelState>) =>
    setState((current) => normalize({ ...current, ...change }));

  // La dirección guarda lo elegido: recargar, volver atrás desde un movimiento o compartir conserva la vista.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const query = serializeState(state, today).toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [state, today]);

  const grain = effectiveGrain(state);
  const comparison = useMemo(() => comparisonRanges(state.period, today), [state.period, today]);

  // Si se navega más atrás de lo cargado (contando el período de comparación), se piden esos años completos.
  const neededFrom =
    comparison.previous.from < from ? `${comparison.previous.from.slice(0, 4)}-01-01` : null;
  const loading = neededFrom !== null && failedFrom !== neededFrom;
  useEffect(() => {
    if (!neededFrom || failedFrom === neededFrom) return;
    let cancelled = false;
    const to = new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    loadPanelDataAction(neededFrom, to)
      .catch(() => null)
      .then((older) => {
        if (cancelled) return;
        if (!older) {
          setFailedFrom(neededFrom);
          return;
        }
        setData((current) => mergePanelData(current, older));
        setFrom(neededFrom);
      });
    return () => {
      cancelled = true;
    };
  }, [neededFrom, failedFrom, from]);

  const money = useMemo(() => {
    const full = new Intl.NumberFormat('es-SV', { style: 'currency', currency });
    const whole = new Intl.NumberFormat('es-SV', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    const compact = new Intl.NumberFormat('es-SV', {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    return {
      full: (n: number) => full.format(n),
      whole: (n: number) => whole.format(n),
      axis: (n: number) => (n >= 10_000 ? compact.format(n) : n.toLocaleString('es-SV')),
    };
  }, [currency]);
  const format = state.measure === 'count' ? (n: number) => n.toLocaleString('es-SV') : money.full;

  // ── Todo sale de aquí: un solo estado y los mismos movimientos para cada tarjeta ────────────────────────────────
  const { labels } = data;
  const scoped = useMemo(() => scopeFacts(data.facts, state.scope), [data.facts, state.scope]);
  const view = useMemo(() => {
    const unfiltered = factsInRange(scoped, state.period);
    const filtered = filterFacts(scoped, state.filters);
    const inPeriod = factsInRange(filtered, state.period);
    const current = factsInRange(filtered, comparison.current);
    const previous = factsInRange(filtered, comparison.previous);
    return {
      unfiltered,
      inPeriod,
      breakdown: factsInRange(filterFacts(scoped, state.filters, state.groupBy), state.period),
      total: aggregate(inPeriod),
      now: aggregate(current),
      before: aggregate(previous),
      rowChange: new Map(
        rowValues(current, previous, state.groupBy, state.measure).map((r) => [r.key, r]),
      ),
      insights: buildInsights({
        facts: filtered,
        period: state.period,
        comparison,
        today,
        labels,
        money: money.whole,
      }),
    };
  }, [
    scoped,
    labels,
    state.period,
    state.filters,
    state.groupBy,
    state.measure,
    comparison,
    today,
    money,
  ]);

  const config: PivotConfig = {
    rows: state.detailBy ? [state.groupBy, state.detailBy] : [state.groupBy],
    column: state.columnBy,
    measure: state.measure,
    grain,
    range: state.period,
  };
  const table = buildPivot(view.inPeriod, config);

  const hasFilters = countFilters(state.filters) > 0;
  const chooseMember = (value: string) =>
    update({ filters: toggleFilter(state.filters, state.groupBy, value) });

  // Solo se ofrecen las variables que separan algo: con un único espacio, o viendo solo lo propio, sobran.
  const dimensions = GROUP_DIMENSIONS.filter(
    (d) =>
      (d !== 'space' || Object.keys(labels.space).length > 1) &&
      (d !== 'person' || state.scope !== 'own'),
  );
  const groupOptions = dimensions.map((value) => ({ value, label: DIMENSION_LABELS[value] }));
  const hasFamily = Object.keys(labels.person).length > 1;

  return (
    <section aria-label="Panel de movimientos" className="panel space-y-4">
      {/* ── Período y filtros: siempre a mano, también al bajar ─────────────────────────────────────────────── */}
      <div className="sticky top-[61px] z-30 -mx-6 border-b border-border bg-background/95 px-6 py-2 backdrop-blur lg:top-0">
        <div className="flex items-center gap-1">
          <IconButton
            label="Período anterior"
            onClick={() => update({ period: movePeriod(state.period, -1) })}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </IconButton>
          <button
            type="button"
            onClick={() => setSheet('period')}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 font-display text-base font-bold hover:bg-muted"
          >
            <span className="truncate">{selectionLabel(state.period)}</span>
            {loading ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
                aria-label="Cargando"
              />
            ) : (
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
          </button>
          <IconButton
            label="Período siguiente"
            disabled={state.period.to >= today}
            onClick={() => update({ period: movePeriod(state.period, 1) })}
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </IconButton>
          <IconButton
            label={hasFilters ? `Filtros (${countFilters(state.filters)} activos)` : 'Filtros'}
            onClick={() => setSheet('filters')}
            className={cn(
              'relative border border-border',
              hasFilters && 'border-primary text-primary',
            )}
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            {hasFilters && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-medium text-primary-foreground">
                {countFilters(state.filters)}
              </span>
            )}
          </IconButton>
        </div>
      </div>

      <ChipRow
        label="Ver por"
        options={UNIT_OPTIONS}
        value={state.period.unit}
        onChange={(unit) => {
          if (unit === 'custom') setSheet('period');
          else {
            // Se conserva el momento que se estaba viendo: de octubre se pasa a su trimestre, no al actual.
            const anchor =
              today >= state.period.from && today <= state.period.to ? today : state.period.from;
            update({ period: periodOf(anchor, unit as TimeGrain) });
          }
        }}
      />

      {(hasFamily || state.scope !== 'own') && (
        <ScopeControl
          value={state.scope}
          onChange={(scope) => setState((current) => withScope(current, scope))}
        />
      )}

      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2">
          {FACT_DIMENSIONS.flatMap((dimension) =>
            (state.filters[dimension] ?? []).map((value) => (
              <button
                key={`${dimension}:${value}`}
                type="button"
                onClick={() => update({ filters: toggleFilter(state.filters, dimension, value) })}
                className="flex h-9 max-w-full items-center gap-1.5 rounded-full bg-primary/10 pl-3 pr-2 text-sm font-medium"
                aria-label={`Quitar filtro ${labels[dimension][value] ?? DIMENSION_LABELS[dimension]}`}
              >
                <span className="truncate">
                  {labels[dimension][value] ?? DIMENSION_LABELS[dimension]}
                </span>
                <X className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )),
          )}
          <button
            type="button"
            onClick={() => update({ filters: {} })}
            className="h-9 px-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Quitar todos
          </button>
        </div>
      )}

      {failedFrom !== null && failedFrom === neededFrom && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ff-yellow/25 bg-ff-yellow/10 px-4 py-3 text-sm">
          No se pudieron cargar los movimientos de esas fechas: las cifras pueden estar incompletas.
          <button
            type="button"
            className="font-medium underline"
            onClick={() => setFailedFrom(null)}
          >
            Reintentar
          </button>
        </p>
      )}

      <div
        aria-busy={loading}
        className={cn('space-y-4 transition-opacity', loading && 'pointer-events-none opacity-50')}
      >
        <Kpis
          total={view.total}
          now={view.now}
          before={view.before}
          partial={comparison.partial}
          currency={currency}
          measure={state.measure}
          onMeasure={(measure) => update({ measure })}
        />

        {view.insights.length > 0 && (
          <Card>
            <CardContent className="py-4">
              <h2 className="font-display text-base">Lo más importante</h2>
              <ul className="mt-2 space-y-1">
                {view.insights.map((insight) => {
                  const { icon: Icon, className } = INSIGHT_ICON[insight.tone];
                  const body = (
                    <>
                      <Icon
                        className={cn('mt-0.5 h-4 w-4 shrink-0', className)}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">{insight.text}</span>
                    </>
                  );
                  const { filter } = insight;
                  const applied = filter && state.filters[filter.dimension]?.includes(filter.value);
                  return (
                    <li key={insight.id} className="text-sm leading-relaxed">
                      {filter && !applied ? (
                        <button
                          type="button"
                          onClick={() =>
                            update({
                              filters: toggleFilter(state.filters, filter.dimension, filter.value),
                            })
                          }
                          className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-muted"
                        >
                          {body}
                          <ChevronRight
                            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <div className="flex items-start gap-2.5 py-2">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
          <Card>
            <CardContent className="py-4">
              <CardHeading
                title={
                  state.measure === 'net'
                    ? 'Ingresos y gastos'
                    : `Evolución de ${MEASURE_LABELS[state.measure].toLowerCase()}`
                }
              >
                <Select
                  label="Dividir por"
                  hideLabel
                  value={grain}
                  options={availableGrains(state.period).map((g) => ({
                    value: g,
                    label: `Por ${TIME_GRAIN_LABELS[g].toLowerCase()}`,
                  }))}
                  onChange={(value) => update({ grain: value as TimeGrain })}
                />
              </CardHeading>
              <TrendChart
                facts={view.inPeriod}
                period={state.period}
                grain={grain}
                measure={state.measure}
                format={format}
                formatAxis={money.axis}
                onZoom={(start) => update({ period: periodOf(start, grain), grain: null })}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="py-4">
              <CardHeading
                title={`${MEASURE_LABELS[state.measure]} por ${DIMENSION_LABELS[state.groupBy].toLowerCase()}`}
              />
              <div className="mb-2 mt-3 [&>div]:-mx-6 [&>div]:px-6 lg:[&>div]:mx-0 lg:[&>div]:px-0">
                <ChipRow
                  label="Agrupar por"
                  options={groupOptions}
                  value={state.groupBy}
                  onChange={(groupBy) => update({ groupBy })}
                />
              </div>
              <BreakdownChart
                key={state.groupBy}
                facts={view.breakdown}
                dimension={state.groupBy}
                measure={state.measure}
                labels={labels[state.groupBy]}
                selected={state.filters[state.groupBy] ?? []}
                format={format}
                onToggle={chooseMember}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardContent className="py-4">
            <CardHeading title={`Resumen por ${DIMENSION_LABELS[state.groupBy].toLowerCase()}`} />
            <div className="mb-3 mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
              <Select
                label="Detallar por"
                value={state.detailBy ?? ''}
                options={dimensionOptions(dimensions, [state.groupBy], 'Sin detalle')}
                onChange={(value) => update({ detailBy: (value || null) as PivotDimension | null })}
              />
              <Select
                label="Comparar en columnas"
                value={state.columnBy ?? ''}
                options={dimensionOptions(
                  dimensions,
                  [state.groupBy, state.detailBy],
                  'Sin columnas',
                )}
                onChange={(value) => update({ columnBy: (value || null) as PivotDimension | null })}
              />
            </div>
            <SummaryTable
              key={`${state.groupBy}-${state.detailBy}`}
              table={table}
              columnBy={state.columnBy}
              measure={state.measure}
              grain={grain}
              labels={labels}
              previous={view.rowChange}
              rowTitle={DIMENSION_LABELS[state.groupBy]}
              format={format}
              onOpen={(path, column, title) =>
                setMovements({
                  title,
                  facts: factsBehind(view.inPeriod, config, table.columns, path, column),
                })
              }
            />
          </CardContent>
        </Card>

        {data.unconverted > 0 && (
          <p className="text-xs text-muted-foreground">
            {data.unconverted === 1
              ? 'Hay 1 movimiento en otra moneda sin tasa de cambio y no está sumado.'
              : `Hay ${data.unconverted} movimientos en otra moneda sin tasa de cambio y no están sumados.`}
          </p>
        )}
      </div>

      <FilterSheet
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        dimensions={dimensions}
        facts={view.unfiltered}
        labels={labels}
        filters={state.filters}
        resultCount={view.inPeriod.length}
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

function rowValues(
  current: readonly Fact[],
  previous: readonly Fact[],
  dimension: PanelState['groupBy'],
  measure: PivotMeasure,
) {
  const before = new Map(
    groupFacts(previous, dimension, measure).map((g) => [g.key, measureValue(g.total, measure)]),
  );
  return groupFacts(current, dimension, measure).map((g) => ({
    key: g.key,
    current: measureValue(g.total, measure),
    previous: before.get(g.key) ?? 0,
  }));
}

function dimensionOptions(
  available: readonly FactDimension[],
  taken: readonly (PivotDimension | null)[],
  none: string,
): { value: string; label: string }[] {
  const dimensions: PivotDimension[] = ['time', ...available];
  return [
    { value: '', label: none },
    ...dimensions
      .filter((d) => !taken.includes(d))
      .map((value) => ({ value, label: DIMENSION_LABELS[value] })),
  ];
}

const SCOPE_NOTE: Record<DebtScope, string | null> = {
  own: null,
  family:
    'Gastos: lo que compraste o prestaste a familiares y amigos. Ingresos: lo que te han abonado.',
  all: 'Suma lo propio con lo prestado a familiares y amigos, y con sus abonos.',
};

/** De quién son los movimientos que se ven: propios, para familiares o amigos, o todos. */
function ScopeControl({
  value,
  onChange,
}: {
  value: DebtScope;
  onChange: (scope: DebtScope) => void;
}) {
  return (
    <div>
      <div
        role="group"
        aria-label="De quién"
        className="flex rounded-xl border border-border bg-muted/60 p-1"
      >
        {PANEL_SCOPES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-10 flex-auto whitespace-nowrap rounded-lg px-2 text-sm font-medium transition-colors',
              option.value === value
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {SCOPE_NOTE[value] && (
        <p className="mt-2 text-xs text-muted-foreground">{SCOPE_NOTE[value]}</p>
      )}
    </div>
  );
}

type Totals = ReturnType<typeof aggregate>;

const savingsRate = (totals: Totals): number | null => {
  const income = measureValue(totals, 'income');
  return income > 0 ? (measureValue(totals, 'net') / income) * 100 : null;
};

/** Las cuatro cifras. Gastos, Ingresos y Balance se tocan para que los gráficos y el resumen muestren esa medida. */
function Kpis({
  total,
  now,
  before,
  partial,
  currency,
  measure,
  onMeasure,
}: {
  total: Totals;
  now: Totals;
  before: Totals;
  partial: boolean;
  currency: string;
  measure: PivotMeasure;
  onMeasure: (measure: PivotMeasure) => void;
}) {
  const rate = savingsRate(total);
  const rateNow = savingsRate(now);
  const rateBefore = savingsRate(before);
  const tile = 'rounded-xl border bg-card px-4 py-3 text-left';

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(['expense', 'income', 'net'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={measure === key}
            onClick={() => onMeasure(key)}
            className={cn(
              tile,
              'transition-colors active:scale-[0.98]',
              measure === key
                ? 'border-foreground ring-1 ring-foreground'
                : 'border-border hover:bg-muted/50',
            )}
          >
            <span className="block text-xs text-muted-foreground">{MEASURE_LABELS[key]}</span>
            <span className="mt-0.5 block truncate font-mono text-lg font-medium sm:text-xl">
              <AnimatedNumber
                value={measureValue(total, key)}
                format={{ kind: 'currency', currency }}
              />
            </span>
            <span className="mt-1 block h-5">
              <Delta
                change={percentChange(measureValue(now, key), measureValue(before, key))}
                goodWhenUp={key !== 'expense'}
              />
            </span>
          </button>
        ))}
        <div className={cn(tile, 'border-border')}>
          <span className="block text-xs text-muted-foreground">Tasa de ahorro</span>
          <span className="mt-0.5 block font-mono text-lg font-medium sm:text-xl">
            {rate === null ? '—' : <AnimatedNumber value={rate} format={{ kind: 'percent' }} />}
          </span>
          <span className="mt-1 block h-5">
            <Delta
              change={rateNow === null || rateBefore === null ? null : rateNow - rateBefore}
              goodWhenUp
              unit=" pts"
            />
          </span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <p>
          {partial
            ? 'Comparado con los mismos días del período anterior.'
            : 'Comparado con el período anterior.'}
        </p>
        <div className="flex gap-1">
          {(['count', 'average'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={measure === key}
              onClick={() => onMeasure(measure === key ? 'expense' : key)}
              className={cn(
                'h-9 rounded-full border px-3',
                measure === key
                  ? 'border-foreground text-foreground'
                  : 'border-border hover:text-foreground',
              )}
            >
              {MEASURE_LABELS[key]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CardHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="min-w-0 font-display text-base leading-tight">{title}</h2>
      {children}
    </div>
  );
}

/** Lista nativa: en el celular abre el selector del sistema, que es lo más cómodo con el dedo. */
function Select({
  label,
  hideLabel = false,
  value,
  options,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className={cn('block', hideLabel ? 'shrink-0' : 'min-w-0')}>
      <span className={hideLabel ? 'sr-only' : 'mb-1 block text-xs text-muted-foreground'}>
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-border bg-card px-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function IconButton({
  label,
  className,
  ...props
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted active:scale-95 disabled:opacity-30',
        className,
      )}
      {...props}
    />
  );
}
