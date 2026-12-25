'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { periodShortLabel, type Fact } from '@flowfinance/shared/utils';
import { factHref, type PanelLabels } from '@/lib/dashboard/panel/facts';
import { Sheet } from './sheet';

const PAGE = 50;

/** Los movimientos que suman una cifra del resumen; cada uno lleva a su pantalla para corregirlo. */
export function MovementsSheet({
  title,
  facts,
  labels,
  format,
  noun = ['movimiento', 'movimientos'],
  onClose,
}: {
  title: string;
  facts: readonly Fact[];
  labels: PanelLabels;
  format: (value: number) => string;
  /** Cómo se llama lo que se lista, en singular y plural. */
  noun?: readonly [string, string];
  onClose: () => void;
}) {
  const [limit, setLimit] = useState(PAGE);

  return (
    <Sheet open onClose={onClose} title={title}>
      <p className="text-xs text-muted-foreground">
        {facts.length} {facts.length === 1 ? noun[0] : noun[1]}
      </p>
      <ul className="mt-1 divide-y divide-border">
        {facts.slice(0, limit).map((fact) => {
          const href = factHref(fact);
          const content = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{fact.label}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {periodShortLabel(fact.date, 'day')} {fact.date.slice(0, 4)} ·{' '}
                  {labels.category[fact.category]} · {labels.payment[fact.payment]}
                </span>
                {fact.note && (
                  <span className="block truncate text-xs text-muted-foreground">{fact.note}</span>
                )}
              </span>
              <span className="shrink-0 font-mono text-sm">
                {fact.flow === 'income' ? '+' : ''}
                {format(fact.amount)}
              </span>
              <ChevronRight
                className={
                  href ? 'h-4 w-4 shrink-0 text-muted-foreground' : 'invisible h-4 w-4 shrink-0'
                }
                aria-hidden="true"
              />
            </>
          );
          return (
            <li key={fact.id}>
              {href ? (
                <Link
                  href={href}
                  className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 hover:bg-muted"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex min-h-14 items-center gap-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {facts.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="mt-2 h-11 w-full rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted"
        >
          Ver más
        </button>
      )}
    </Sheet>
  );
}
