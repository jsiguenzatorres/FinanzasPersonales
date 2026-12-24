'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import {
  groupFacts,
  measureValue,
  type Fact,
  type FactDimension,
  type PivotMeasure,
} from '@flowfinance/shared/utils';
import { cn } from '@flowfinance/ui';

const VISIBLE = 6;

/** Barras de mayor a menor. Tocar una filtra todo el panel por ella; tocarla otra vez quita el filtro. */
export function BreakdownChart({
  facts,
  dimension,
  measure,
  labels,
  selected,
  format,
  onToggle,
}: {
  /** Movimientos del período con todos los filtros menos el de esta variable. */
  facts: readonly Fact[];
  dimension: FactDimension;
  measure: PivotMeasure;
  labels: Record<string, string>;
  selected: readonly string[];
  format: (value: number) => string;
  onToggle: (key: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const groups = groupFacts(facts, dimension, measure).map((g) => ({
    key: g.key,
    value: measureValue(g.total, measure),
  }));
  if (groups.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Nada que mostrar con esta selección.
      </p>
    );
  }

  const max = Math.max(...groups.map((g) => Math.abs(g.value)), 0.01);
  // El porcentaje solo tiene sentido si las partes suman un todo.
  const total = groups.reduce((sum, g) => sum + g.value, 0);
  const showShare = measure !== 'net' && measure !== 'average' && total > 0;
  const visible = expanded
    ? groups
    : groups.filter((g, i) => i < VISIBLE || selected.includes(g.key));

  return (
    <div>
      <ul className="-mx-2">
        {visible.map((group) => {
          const isSelected = selected.includes(group.key);
          const income = measure === 'income' || (measure === 'net' && group.value > 0);
          return (
            <li key={group.key}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggle(group.key)}
                className={cn(
                  'block w-full rounded-lg px-2 py-2 text-left transition-[opacity,background-color] hover:bg-muted/60',
                  selected.length > 0 && !isSelected && 'opacity-45',
                )}
              >
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className="truncate font-medium">{labels[group.key] ?? group.key}</span>
                  </span>
                  <span className="shrink-0 font-mono">
                    {format(group.value)}
                    {showShare && (
                      <span className="ml-2 inline-block w-9 text-right text-xs text-muted-foreground">
                        {Math.round((group.value / total) * 100)}%
                      </span>
                    )}
                  </span>
                </span>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-r-[4px] bg-muted">
                  <span
                    className="block h-full rounded-r-[4px] transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${Math.max(1, (Math.abs(group.value) / max) * 100)}%`,
                      backgroundColor: income ? 'var(--panel-income)' : 'var(--panel-expense)',
                    }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {groups.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 h-10 w-full rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {expanded ? 'Ver menos' : `Ver ${groups.length - visible.length} más`}
        </button>
      )}
    </div>
  );
}
