'use client';

import { useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  groupFacts,
  measureValue,
  type Fact,
  type FactDimension,
  type FactFilters,
} from '@flowfinance/shared/utils';
import { Button, Input, cn } from '@flowfinance/ui';
import type { PanelLabels } from '@/lib/dashboard/panel/facts';
import { DIMENSION_LABELS, countFilters, toggleFilter } from '@/lib/dashboard/panel/state';
import { Sheet } from './sheet';

/** Con más opciones que estas aparece el buscador. */
const SEARCH_FROM = 9;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Todos los filtros en un solo lugar. Se aplican al instante: el botón solo cierra. */
export function FilterSheet({
  open,
  onClose,
  dimensions,
  facts,
  labels,
  filters,
  resultCount,
  format,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  /** Variables por las que se puede filtrar ahora. */
  dimensions: readonly FactDimension[];
  /** Movimientos del período sin filtrar: de ahí salen las opciones. */
  facts: readonly Fact[];
  labels: PanelLabels;
  filters: FactFilters;
  resultCount: number;
  format: (value: number) => string;
  onChange: (filters: FactFilters) => void;
}) {
  const [section, setSection] = useState<FactDimension | null>('category');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtros"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={countFilters(filters) === 0}
            onClick={() => onChange({})}
          >
            Limpiar
          </Button>
          <Button type="button" className="h-11 flex-1" onClick={onClose}>
            Ver {resultCount} {resultCount === 1 ? 'movimiento' : 'movimientos'}
          </Button>
        </>
      }
    >
      <div className="divide-y divide-border">
        {dimensions.map((dimension) => (
          <FilterSection
            key={dimension}
            dimension={dimension}
            open={section === dimension}
            onOpen={() => setSection(section === dimension ? null : dimension)}
            facts={facts}
            labels={labels[dimension]}
            selected={filters[dimension] ?? []}
            format={format}
            onToggle={(value) => onChange(toggleFilter(filters, dimension, value))}
          />
        ))}
      </div>
    </Sheet>
  );
}

function FilterSection({
  dimension,
  open,
  onOpen,
  facts,
  labels,
  selected,
  format,
  onToggle,
}: {
  dimension: FactDimension;
  open: boolean;
  onOpen: () => void;
  facts: readonly Fact[];
  labels: Record<string, string>;
  selected: readonly string[];
  format: (value: number) => string;
  onToggle: (value: string) => void;
}) {
  const [query, setQuery] = useState('');

  const options = open ? optionsOf(facts, dimension, selected) : [];
  const shown = options.filter((o) => normalize(labels[o.key] ?? o.key).includes(normalize(query)));

  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        onClick={onOpen}
        className="flex min-h-12 w-full items-center justify-between gap-3 text-left font-medium"
      >
        <span>{DIMENSION_LABELS[dimension]}</span>
        <span className="flex items-center gap-2">
          {selected.length > 0 && (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
              {selected.length}
            </span>
          )}
          <ChevronDown
            className={cn(
              'h-4 w-4 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && (
        <div className="pb-3">
          {options.length >= SEARCH_FROM && (
            <div className="relative mb-2">
              <Search
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar"
                aria-label={`Buscar en ${DIMENSION_LABELS[dimension]}`}
                className="h-11 pl-9 text-base"
              />
            </div>
          )}
          {shown.length === 0 && (
            <p className="py-3 text-sm text-muted-foreground">Sin resultados.</p>
          )}
          <ul>
            {shown.map((option) => {
              const checked = selected.includes(option.key);
              return (
                <li key={option.key}>
                  <label className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={checked}
                      onChange={() => onToggle(option.key)}
                    />
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded border peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
                        checked
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/50',
                      )}
                      aria-hidden="true"
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {labels[option.key] ?? option.key}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {format(option.amount)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Opciones por monto movido; las elegidas que no tienen movimientos en este período también, para poder quitarlas. */
function optionsOf(facts: readonly Fact[], dimension: FactDimension, selected: readonly string[]) {
  const options = groupFacts(facts, dimension, 'count').map((g) => ({
    key: g.key,
    amount: measureValue(g.total, 'expense') + measureValue(g.total, 'income'),
  }));
  if (dimension !== 'weekday') options.sort((a, b) => b.amount - a.amount);
  const present = new Set(options.map((o) => o.key));
  return [
    ...options,
    ...selected.filter((k) => !present.has(k)).map((key) => ({ key, amount: 0 })),
  ];
}
