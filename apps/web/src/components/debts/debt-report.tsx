import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { DEBT_KIND_META, type DebtOverview } from '@/lib/debts/overview';
import { OwnershipSummary, SplitBar } from './ownership';

/** Todo lo que se debe, por tipo de deuda, con lo propio y lo de familiares lado a lado. */
export function DebtReport({ overview }: { overview: DebtOverview }) {
  const { currency, rows, total, complete } = overview;
  if (total.total <= 0) return null;
  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);

  return (
    <OwnershipSummary
      title="Todo lo que debes"
      groups={[{ currency, split: total }]}
      complete={complete}
    >
      {total.family > 0 && (
        <div>
          <h3 className="font-display text-sm">Por tipo de deuda</h3>
          <ul className="mt-1 divide-y divide-border">
            {rows.map(({ kind, split }) => (
              <li key={kind}>
                <Link
                  href={DEBT_KIND_META[kind].href}
                  className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted"
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex justify-between gap-3 text-sm">
                      <span className="truncate">{DEBT_KIND_META[kind].label}</span>
                      <span className="shrink-0 font-mono">{fmt(split.total)}</span>
                    </span>
                    <SplitBar split={split} className="h-1.5" />
                    <span className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                      <span>Propio {fmt(split.own)}</span>
                      <span>De familiares {fmt(split.family)}</span>
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </OwnershipSummary>
  );
}
