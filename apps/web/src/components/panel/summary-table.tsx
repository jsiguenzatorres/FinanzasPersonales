'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  measureValue,
  percentChange,
  type Aggregate,
  type PivotDimension,
  type PivotMeasure,
  type PivotNode,
  type PivotTable,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { cn } from '@flowfinance/ui';
import { memberLabel, type PanelLabels } from '@/lib/dashboard/panel/facts';
import { Delta } from './delta';

const VISIBLE = 8;
/** Del segundo nivel se muestran menos, para que el primero no se pierda de vista. */
const VISIBLE_CHILDREN = 5;

/**
 * Resumen agrupado: los dos niveles a la vista (cada grupo se puede cerrar) y columnas opcionales para comparar lado a
 * lado.
 */
export function SummaryTable({
  table,
  columnBy,
  measure,
  grain,
  labels,
  previous,
  rowTitle,
  format,
  onOpen,
}: {
  table: PivotTable;
  columnBy: PivotDimension | null;
  measure: PivotMeasure;
  grain: TimeGrain;
  labels: PanelLabels;
  /** Valor de cada fila principal en el período anterior; sin él se muestra qué parte del total es cada una. */
  previous?: ReadonlyMap<string, { current: number; previous: number }>;
  rowTitle: string;
  format: (value: number) => string;
  /** Muestra los movimientos que suman una celda. */
  onOpen: (path: string[], column: string | null, title: string) => void;
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [complete, setComplete] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState(false);

  if (table.rows.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Nada que mostrar con esta selección.
      </p>
    );
  }

  const value = (agg: Aggregate | undefined) => (agg ? measureValue(agg, measure) : null);
  const rows = expanded ? table.rows : table.rows.slice(0, VISIBLE);
  const total = measureValue(table.total, measure);
  const extraColumn = !columnBy && (previous !== undefined || total > 0);
  const columnTitle = (key: string) => memberLabel(key, columnBy!, labels, grain);

  const cell = (
    agg: Aggregate | undefined,
    path: string[],
    column: string | null,
    title: string,
  ) => {
    const amount = value(agg);
    if (amount === null) return <span className="px-2 text-muted-foreground/60">—</span>;
    return (
      <button
        type="button"
        onClick={() => onOpen(path, column, title)}
        className="-my-1 inline-flex min-h-10 items-center rounded-md px-2 font-mono hover:bg-muted"
        aria-label={`${title}: ${format(amount)}. Ver movimientos`}
      >
        {format(amount)}
      </button>
    );
  };

  const renderRow = (node: PivotNode, depth: number): React.ReactNode[] => {
    const id = node.path.join('/');
    const name = memberLabel(node.key, node.dimension, labels, grain);
    const isOpen = !closed.has(id);
    const hasChildren = node.children.length > 0;
    const before = depth === 0 ? previous?.get(node.key) : undefined;
    const children = complete.has(id) ? node.children : node.children.slice(0, VISIBLE_CHILDREN);
    const hidden = node.children.length - children.length;
    return [
      <tr key={id} className={cn('border-t border-border', depth > 0 && 'bg-muted/30')}>
        <th
          scope="row"
          className={cn(
            'sticky left-0 z-10 max-w-[9.5rem] py-1 pr-2 text-left font-normal sm:max-w-[16rem]',
            depth > 0
              ? 'bg-[color-mix(in_srgb,hsl(var(--muted))_30%,hsl(var(--card)))] pl-6'
              : 'bg-card',
          )}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() =>
                setClosed((current) => {
                  const next = new Set(current);
                  if (!next.delete(id)) next.add(id);
                  return next;
                })
              }
              className="flex min-h-10 w-full items-center gap-1 text-left font-medium"
            >
              <ChevronRight
                className={cn(
                  'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                  isOpen && 'rotate-90',
                )}
                aria-hidden="true"
              />
              <span className="line-clamp-4 break-words">{name}</span>
            </button>
          ) : (
            <span className={cn('flex min-h-10 items-center', depth === 0 && 'font-medium')}>
              <span className="line-clamp-4 break-words">{name}</span>
            </span>
          )}
        </th>
        {table.columns.map((column) => (
          <td key={column} className="whitespace-nowrap py-1 text-right">
            {cell(node.cells[column], node.path, column, `${name} · ${columnTitle(column)}`)}
          </td>
        ))}
        <td className={cn('whitespace-nowrap py-1 text-right', columnBy && 'font-medium')}>
          {cell(node.total, node.path, null, name)}
        </td>
        {extraColumn && (
          <td className="w-[4.5rem] whitespace-nowrap py-1 pl-1 text-right">
            {!previous && (
              <span className="font-mono text-xs text-muted-foreground">
                {Math.round((measureValue(node.total, measure) / total) * 100)}%
              </span>
            )}
            {before && (
              <Delta
                change={percentChange(before.current, before.previous)}
                goodWhenUp={measure === 'income' || measure === 'net'}
                neutral={measure === 'count'}
              />
            )}
          </td>
        )}
      </tr>,
      ...(isOpen ? children.flatMap((child) => renderRow(child, depth + 1)) : []),
      ...(isOpen && hidden > 0
        ? [
            <tr key={`${id}/más`} className="bg-muted/30">
              <td colSpan={table.columns.length + 3} className="py-0.5 pl-5">
                <button
                  type="button"
                  onClick={() => setComplete((current) => new Set(current).add(id))}
                  className="min-h-10 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Ver {hidden} más de {name}
                </button>
              </td>
            </tr>,
          ]
        : []),
    ];
  };

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm [&_tbody_th]:border-t [&_td]:border-t [&_td]:border-border [&_th]:border-border">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-card py-2 pr-2 text-left font-medium"
              >
                {rowTitle}
              </th>
              {table.columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="max-w-[8rem] truncate whitespace-nowrap px-2 py-2 text-right font-medium"
                >
                  {columnTitle(column)}
                </th>
              ))}
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Total
              </th>
              {extraColumn && (
                <th scope="col" className="py-2 pl-1 text-right font-medium">
                  {previous ? 'vs. antes' : '% del total'}
                </th>
              )}
            </tr>
          </thead>
          <tbody>{rows.flatMap((row) => renderRow(row, 0))}</tbody>
          <tfoot>
            <tr className="font-medium">
              <th scope="row" className="sticky left-0 z-10 border-t bg-card py-1 pr-2 text-left">
                Total
              </th>
              {table.columns.map((column) => (
                <td key={column} className="whitespace-nowrap py-1 text-right">
                  {cell(table.columnTotals[column], [], column, `Total · ${columnTitle(column)}`)}
                </td>
              ))}
              <td className="whitespace-nowrap py-1 text-right">
                {cell(table.total, [], null, 'Total')}
              </td>
              {extraColumn && <td />}
            </tr>
          </tfoot>
        </table>
      </div>
      {table.rows.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 h-10 w-full rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {expanded ? 'Ver menos' : `Ver ${table.rows.length - VISIBLE} más`}
        </button>
      )}
    </div>
  );
}
