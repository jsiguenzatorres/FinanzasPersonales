'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  aggregate,
  enumeratePeriods,
  groupFacts,
  measureValue,
  periodLongLabel,
  periodShortLabel,
  type Aggregate,
  type Fact,
  type PeriodSelection,
  type PivotMeasure,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { cn } from '@flowfinance/ui';

const PLOT_HEIGHT = 168;
/** Ancho mínimo por período: con menos, el dedo no acierta y la fila se desliza. */
const MIN_SLOT = 18;
/** Ancho del área de barras en el celular más angosto que se cuida, para decidir cuántas etiquetas caben. */
const PHONE_PLOT = 230;

interface Series {
  key: 'expense' | 'income' | 'value';
  label: string;
  color: string;
  value: (agg: Aggregate) => number;
}

function seriesFor(measure: PivotMeasure): Series[] {
  const expense: Series = {
    key: 'expense',
    label: 'Gastos',
    color: 'var(--panel-expense)',
    value: (a) => measureValue(a, 'expense'),
  };
  const income: Series = {
    key: 'income',
    label: 'Ingresos',
    color: 'var(--panel-income)',
    value: (a) => measureValue(a, 'income'),
  };
  if (measure === 'net') return [income, expense];
  if (measure === 'income') return [income];
  if (measure === 'expense') return [expense];
  return [
    {
      key: 'value',
      label: '',
      color: 'var(--panel-expense)',
      value: (a) => measureValue(a, measure),
    },
  ];
}

/** Divisiones redondas para el eje, tres como máximo: 0 · 200 · 400 · 600. */
export function niceScale(max: number, integers = false): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  if (integers) step = Math.max(1, Math.ceil(step));
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

export function TrendChart({
  facts,
  period,
  grain,
  measure,
  format,
  formatAxis,
  onZoom,
}: {
  /** Movimientos del período, ya filtrados. */
  facts: readonly Fact[];
  period: PeriodSelection;
  grain: TimeGrain;
  measure: PivotMeasure;
  format: (value: number) => string;
  formatAxis: (value: number) => string;
  /** Pasa a ver solo el período elegido. */
  onZoom: (start: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const { starts, byStart, ticks, series } = useMemo(() => {
    const starts = enumeratePeriods(period, grain);
    const byStart = new Map(groupFacts(facts, 'time', 'count', grain).map((g) => [g.key, g.total]));
    const series = seriesFor(measure);
    const max = Math.max(
      0,
      ...[...byStart.values()].flatMap((agg) => series.map((s) => s.value(agg))),
    );
    return { starts, byStart, series, ticks: niceScale(max, measure === 'count') };
  }, [facts, period, grain, measure]);

  // Si no cabe entero, se abre donde está lo más reciente y no en enero.
  const lastWithData = starts.findLastIndex((start) => byStart.has(start));
  useEffect(() => {
    const box = scroller.current;
    if (!box || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = ((lastWithData + 1) / starts.length) * box.scrollWidth - box.clientWidth;
  }, [lastWithData, starts.length]);

  const top = ticks[ticks.length - 1]!;
  const empty = aggregate([]);
  const active = selected && starts.includes(selected) ? selected : null;
  const activeTotal = active ? (byStart.get(active) ?? empty) : null;
  const axisLabels = starts.map((start) => axisLabel(start, grain, period));
  // Si no caben todas las etiquetas, se rotula una de cada tantas, siempre desde la primera.
  const slot = Math.max(MIN_SLOT, PHONE_PLOT / starts.length);
  const labelWidth = Math.max(...axisLabels.map((l) => l.length)) * 6.5 + 8;
  const labelEvery = Math.max(1, Math.ceil(labelWidth / slot));

  if (top === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No hay movimientos para graficar en este período.
      </p>
    );
  }

  return (
    <div>
      <div className="mt-2 flex min-h-12 items-center justify-between gap-3" aria-live="polite">
        {active && activeTotal ? (
          <>
            <div className="min-w-0 text-sm">
              <p className="truncate text-xs text-muted-foreground">
                {periodLongLabel(active, grain)}
              </p>
              <p className="flex flex-wrap gap-x-3 font-mono font-medium">
                {series.map((s) => (
                  <span key={s.key} className="flex items-center gap-1.5">
                    {series.length > 1 && <Swatch color={s.color} label={s.label} />}
                    {format(s.value(activeTotal))}
                  </span>
                ))}
              </p>
            </div>
            {starts.length > 1 && (
              <button
                type="button"
                onClick={() => onZoom(active)}
                className="flex h-10 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-xs font-medium hover:bg-muted"
              >
                Ver solo esto
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </>
        ) : (
          <div className="flex gap-4 text-xs text-muted-foreground">
            {series.length > 1
              ? series.map((s) => (
                  <span key={s.key} className="flex items-center gap-1.5">
                    <Swatch color={s.color} />
                    {s.label}
                  </span>
                ))
              : 'Toca una columna para ver su detalle.'}
          </div>
        )}
      </div>

      <div className="mt-2 flex">
        <div
          className="relative w-11 shrink-0 text-right font-mono text-[11px] text-muted-foreground"
          style={{ height: PLOT_HEIGHT }}
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-2 translate-y-1/2 leading-none"
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {formatAxis(tick)}
            </span>
          ))}
        </div>
        <div
          ref={scroller}
          className={cn(
            'min-w-0 flex-1 pt-1.5 [margin-top:-6px]',
            starts.length * MIN_SLOT > PHONE_PLOT && 'overflow-x-auto overflow-y-hidden',
          )}
        >
          <div className="relative" style={{ minWidth: starts.length * MIN_SLOT }}>
            <div
              className="pointer-events-none absolute inset-x-0 top-0"
              style={{ height: PLOT_HEIGHT }}
            >
              {ticks.map((tick) => (
                <div
                  key={tick}
                  className="absolute inset-x-0 border-t border-border"
                  style={{ bottom: `${(tick / top) * 100}%` }}
                />
              ))}
            </div>
            <div className="relative flex">
              {starts.map((start, i) => {
                const total = byStart.get(start) ?? empty;
                return (
                  <button
                    key={start}
                    type="button"
                    aria-pressed={start === active}
                    aria-label={`${periodLongLabel(start, grain)}: ${series
                      .map((s) => `${s.label} ${format(s.value(total))}`.trim())
                      .join(', ')}`}
                    onClick={() => setSelected(start === active ? null : start)}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setSelected(start)}
                    className="group min-w-0 flex-1 focus-visible:outline-none"
                  >
                    <span
                      className={cn(
                        'flex items-end justify-center gap-[2px] rounded-t-md px-[2px] transition-colors',
                        start === active
                          ? 'bg-foreground/[0.07]'
                          : 'group-hover:bg-foreground/[0.04]',
                        'group-focus-visible:ring-2 group-focus-visible:ring-ring',
                      )}
                      style={{ height: PLOT_HEIGHT }}
                    >
                      {series.map((s) => (
                        <span
                          key={s.key}
                          className="w-full max-w-6 rounded-t-[4px] transition-[height] duration-300 motion-reduce:transition-none"
                          style={{
                            height: `${(Math.max(0, s.value(total)) / top) * 100}%`,
                            backgroundColor: s.color,
                          }}
                        />
                      ))}
                    </span>
                    <span className="relative block h-6 text-[11px] text-muted-foreground">
                      {i % labelEvery === 0 && (
                        <span
                          className={cn(
                            'absolute top-1.5 whitespace-nowrap',
                            i === 0 && labelWidth > slot ? 'left-0' : 'left-1/2 -translate-x-1/2',
                          )}
                        >
                          {axisLabels[i]}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Etiqueta mínima: de la semana, el día en que empieza; el año solo si lo que se ve abarca más de uno. */
function axisLabel(start: string, grain: TimeGrain, period: PeriodSelection): string {
  const label = periodShortLabel(start, grain === 'week' ? 'day' : grain);
  const oneYear = period.from.slice(0, 4) === period.to.slice(0, 4);
  return oneYear && grain !== 'week' && grain !== 'day' ? label.replace(/ \d{2}$/, '') : label;
}

export function Swatch({ color, label }: { color: string; label?: string }) {
  return (
    <span
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
      style={{ backgroundColor: color }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
