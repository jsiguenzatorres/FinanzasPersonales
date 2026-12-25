'use client';

import { ArrowUpDown, CalendarDays, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import {
  TIME_GRAIN_LABELS,
  movePeriod,
  periodOf,
  selectionLabel,
  type DebtScope,
  type PeriodSelection,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { cn } from '@flowfinance/ui';
import { PANEL_SCOPES, PERIOD_UNITS } from '@/lib/dashboard/panel/state';
import { ChipRow } from './chips';

export function IconButton({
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

/** Lista nativa: en el celular abre el selector del sistema, que es lo más cómodo con el dedo. */
export function Select({
  label,
  hideLabel = false,
  value,
  options,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  value: string;
  options: readonly { value: string; label: string }[];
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

/** Anterior, período elegido (se toca para cambiarlo) y siguiente. `children` va al final de la fila. */
export function PeriodNav({
  period,
  today,
  loading,
  onChange,
  onPick,
  children,
}: {
  period: PeriodSelection;
  today: string;
  loading: boolean;
  onChange: (period: PeriodSelection) => void;
  onPick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1">
      <IconButton label="Período anterior" onClick={() => onChange(movePeriod(period, -1))}>
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      <button
        type="button"
        onClick={onPick}
        className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 font-display text-base font-bold hover:bg-muted"
      >
        <span className="truncate">{selectionLabel(period)}</span>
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
        disabled={period.to >= today}
        onClick={() => onChange(movePeriod(period, 1))}
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      {children}
    </div>
  );
}

const UNIT_OPTIONS = [
  ...PERIOD_UNITS.map((unit) => ({ value: unit as string, label: TIME_GRAIN_LABELS[unit] })),
  { value: 'custom', label: 'Fechas' },
];

/** Semana, mes, trimestre… Va en una fila con otros botones a la derecha. */
export function PeriodUnits({
  period,
  today,
  onChange,
  onCustom,
}: {
  period: PeriodSelection;
  today: string;
  onChange: (period: PeriodSelection) => void;
  onCustom: () => void;
}) {
  return (
    <div className="min-w-0 flex-1 [&>div]:mr-0 [&>div]:pr-0">
      <ChipRow
        label="Ver por"
        options={UNIT_OPTIONS}
        value={period.unit}
        onChange={(unit) => {
          if (unit === 'custom') return onCustom();
          // Se conserva el momento que se estaba viendo: de octubre se pasa a su trimestre, no al actual.
          const anchor = today >= period.from && today <= period.to ? today : period.from;
          onChange(periodOf(anchor, unit as TimeGrain));
        }}
      />
    </div>
  );
}

/** De quién son los movimientos que se ven: propios, para familiares o amigos, o todos. */
export function ScopeControl({
  value,
  onChange,
}: {
  value: DebtScope;
  onChange: (scope: DebtScope) => void;
}) {
  return (
    <SegmentedControl label="De quién" options={PANEL_SCOPES} value={value} onChange={onChange} />
  );
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-xl border border-border bg-muted/60 p-1"
    >
      {options.map((option) => (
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
  );
}

/** Los dos niveles de un resumen, con un botón para invertirlos: fuente y categoría, o categoría y fuente. */
export function PairPicker<T extends string>({
  options,
  first,
  second,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  first: T;
  second: T;
  onChange: (first: T, second: T) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:max-w-lg">
      <Select
        label="Agrupar por"
        value={first}
        options={options}
        // Elegir el que ya está en el otro lado los intercambia.
        onChange={(value) => onChange(value as T, value === second ? first : second)}
      />
      <IconButton
        label="Invertir el orden"
        onClick={() => onChange(second, first)}
        className="h-10 w-10 border border-border"
      >
        <ArrowUpDown className="h-4 w-4 rotate-90" aria-hidden="true" />
      </IconButton>
      <Select
        label="y después por"
        value={second}
        options={options}
        onChange={(value) => onChange(value === first ? second : first, value as T)}
      />
    </div>
  );
}
