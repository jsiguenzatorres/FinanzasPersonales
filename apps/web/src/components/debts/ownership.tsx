import Link from 'next/link';
import { Users } from 'lucide-react';
import { ownershipOf, type DebtScope, type DebtSplit } from '@flowfinance/shared/utils';
import { Card, CardContent, cn } from '@flowfinance/ui';
import { SCOPE_LABELS, peopleLabel, scopeHref } from '@/lib/debts/scope';

const SCOPES: readonly DebtScope[] = ['all', 'own', 'family'];

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);

/** Todas / Propias / Familiares o amigos. Son enlaces: la vista elegida queda en la dirección de la página. */
export function ScopeTabs({
  path,
  scope,
  masculine = false,
}: {
  path: string;
  scope: DebtScope;
  /** «Todos / Propios», para gastos; si no, «Todas / Propias», para deudas. */
  masculine?: boolean;
}) {
  return (
    <nav aria-label="De quién" className="flex rounded-xl border border-border bg-muted/60 p-1">
      {SCOPES.map((option) => (
        <Link
          key={option}
          href={scopeHref(path, option)}
          aria-current={option === scope ? 'page' : undefined}
          scroll={false}
          className={cn(
            'flex min-h-10 flex-auto items-center justify-center whitespace-nowrap rounded-lg px-2 text-sm font-medium transition-colors',
            option === scope
              ? 'bg-foreground text-background'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {masculine ? SCOPE_LABELS[option].replace(/as$/, 'os') : SCOPE_LABELS[option]}
        </Link>
      ))}
    </nav>
  );
}

/** Barra propio / familiares. Los montos van escritos al lado: el color nunca es la única pista. */
export function SplitBar({ split, className }: { split: DebtSplit; className?: string }) {
  if (split.total <= 0) return null;
  const family = (split.family / split.total) * 100;
  return (
    <div className={cn('flex h-2.5 w-full gap-0.5 overflow-hidden', className)} aria-hidden="true">
      {split.own > 0 && (
        <div
          className="min-w-1 rounded-sm"
          style={{ flexGrow: 100 - family, flexBasis: 0, backgroundColor: 'var(--panel-expense)' }}
        />
      )}
      {split.family > 0 && (
        <div
          className="min-w-1 rounded-sm"
          style={{ flexGrow: family, flexBasis: 0, backgroundColor: 'var(--panel-family)' }}
        />
      )}
    </div>
  );
}

function Legend({
  color,
  label,
  amount,
  share,
}: {
  color: string;
  label: string;
  amount: string;
  share: number;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span
          className="h-2 w-2 shrink-0 rounded-sm"
          style={{ backgroundColor: color }}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </p>
      <p className="font-mono text-base">{amount}</p>
      <p className="text-xs text-muted-foreground">{Math.round(share)} %</p>
    </div>
  );
}

/** Total de una moneda dividido entre lo propio y lo de familiares, con el detalle por persona. */
export function OwnershipSummary({
  title,
  groups,
  complete = true,
  children,
}: {
  title: string;
  groups: readonly { currency: string; split: DebtSplit }[];
  complete?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Card className="animate-fade-in-up">
      <CardContent className="space-y-4 py-5">
        {groups.map(({ currency, split }) => (
          <div key={currency} className="space-y-3">
            <div>
              <p className="text-xs text-muted-foreground">{title}</p>
              <p className="font-mono text-2xl font-medium">{money(split.total, currency)}</p>
            </div>
            {split.family > 0 && (
              <>
                <SplitBar split={split} />
                <div className="grid grid-cols-2 gap-4">
                  <Legend
                    color="var(--panel-expense)"
                    label="Propias"
                    amount={money(split.own, currency)}
                    share={(split.own / split.total) * 100}
                  />
                  <Legend
                    color="var(--panel-family)"
                    label="Familiares o amigos"
                    amount={money(split.family, currency)}
                    share={(split.family / split.total) * 100}
                  />
                </div>
                <ul className="divide-y divide-border border-t border-border">
                  {split.people.map((person) => (
                    <li key={person.key} className="flex justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 truncate">{person.name}</span>
                      <span className="shrink-0 font-mono">{money(person.amount, currency)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ))}
        {!complete && <OwnershipUnavailable />}
        {children}
      </CardContent>
    </Card>
  );
}

export function OwnershipUnavailable() {
  return (
    <p className="text-xs text-ff-red">
      No se pudieron leer tus préstamos, así que no se separó lo de familiares. Recarga la página.
    </p>
  );
}

/** «Para Ana» o «Para Ana y 2 más»; nada si la deuda es solo propia. */
export function OwnershipBadge({ split }: { split: DebtSplit }) {
  if (ownershipOf(split) === 'own') return null;
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-ff-purple/10 px-2 py-0.5 text-xs text-foreground">
      <Users
        className="h-3 w-3 shrink-0"
        style={{ color: 'var(--panel-family)' }}
        aria-hidden="true"
      />
      <span className="truncate">{peopleLabel(split)}</span>
    </span>
  );
}

/** Una línea con las dos partes de una deuda mixta. */
export function SplitLine({ split, currency }: { split: DebtSplit; currency: string }) {
  if (ownershipOf(split) !== 'mixed') return null;
  return (
    <p className="text-xs text-muted-foreground">
      Propio <span className="font-mono text-foreground">{money(split.own, currency)}</span> · de
      familiares <span className="font-mono text-foreground">{money(split.family, currency)}</span>
    </p>
  );
}
