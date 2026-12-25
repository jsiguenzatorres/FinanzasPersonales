import { ChevronDown } from 'lucide-react';
import { Card, CardContent, cn } from '@flowfinance/ui';
import { shortDate } from '@/lib/reports/format';
import { dueLabel, groupBySource, statementNotes } from '@/lib/statements/report';
import type { CurrencyStatement, Statement } from '@/lib/statements/statement';

/** El estado de cuenta en pantalla: las mismas cifras y el mismo orden que el PDF. */
export function StatementView({ statement, lender }: { statement: Statement; lender: string }) {
  return (
    <div className="panel space-y-6">
      {statement.currencies.map((own) => (
        <CurrencySection
          key={own.currency}
          own={own}
          showCurrency={statement.currencies.length > 1}
        />
      ))}
      <ul className="space-y-1 text-xs text-muted-foreground">
        {statementNotes(statement, lender)
          // La invitación a escribir es para quien lo recibe, no para quien lo prepara.
          .slice(0, -1)
          .map((note) => (
            <li key={note}>{note}</li>
          ))}
      </ul>
    </div>
  );
}

function CurrencySection({ own, showCurrency }: { own: CurrencyStatement; showCurrency: boolean }) {
  const format = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: own.currency }).format(n);
  const share = own.lent > 0 ? Math.round((own.paid / own.lent) * 100) : 0;

  return (
    <section className="space-y-4" aria-label={`Resumen en ${own.currency}`}>
      {showCurrency && <h2 className="font-display text-lg">{own.currency}</h2>}
      <Card>
        <CardContent className="space-y-4 py-5">
          <div>
            <p className="text-xs text-muted-foreground">Saldo pendiente</p>
            <p className="font-mono text-3xl font-medium">{format(own.pending)}</p>
            {own.overdue > 0 && (
              <p className="text-sm text-ff-red">{format(own.overdue)} ya venció</p>
            )}
          </div>
          <div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div
                className="h-full rounded-full"
                style={{ width: `${share}%`, backgroundColor: 'var(--panel-income)' }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Abonó <span className="font-mono text-foreground">{format(own.paid)}</span> de{' '}
              <span className="font-mono text-foreground">{format(own.lent)}</span> ({share} %)
            </p>
          </div>
          <dl className="grid grid-cols-1 gap-x-6 border-t border-border pt-3 text-sm sm:grid-cols-2">
            <Line term="Saldo al empezar el mes" value={format(own.month.opening)} />
            <Line term="Préstamos y compras del mes" value={format(own.month.lent)} />
            <Line term="Abonos del mes" value={format(own.month.paid)} />
          </dl>
        </CardContent>
      </Card>

      {own.open.length > 0 && (
        <Block title="Pendiente por fuente y categoría">
          <div className="divide-y divide-border">
            {groupBySource(own.open).map((source) => (
              <details key={source.label} className="group" open>
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 py-2 [&::-webkit-details-marker]:hidden">
                  <ChevronDown
                    className="h-4 w-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">{source.label}</span>
                  <span className="shrink-0 font-mono text-sm font-medium">
                    {format(source.total.balance)}
                  </span>
                </summary>
                {source.categories.map((category) => (
                  <div key={category.label} className="pb-3 pl-6">
                    <p className="flex justify-between gap-3 text-xs font-medium text-muted-foreground">
                      <span className="truncate">{category.label}</span>
                      <span className="shrink-0 font-mono">{format(category.total.balance)}</span>
                    </p>
                    <ul>
                      {category.rows.map(({ loan, paid, balance }) => (
                        <li key={loan.id} className="flex justify-between gap-3 py-1.5 text-sm">
                          <span className="min-w-0">
                            <span className="block truncate">{loan.concept}</span>
                            <span className="block text-xs text-muted-foreground">
                              {shortDate(loan.date)} · {loan.terms}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-mono">{format(balance)}</span>
                            {paid > 0 && (
                              <span className="block text-xs text-muted-foreground">
                                de {format(loan.original)}
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </details>
            ))}
          </div>
        </Block>
      )}

      {own.due.length > 0 && (
        <Block title="Próximos pagos">
          <ul className="divide-y divide-border">
            {own.due.map((item) => (
              <Entry
                key={`${item.loan.id}-${item.kind}`}
                title={item.loan.concept}
                detail={`${shortDate(item.date)} · ${dueLabel(item)}`}
                amount={format(item.amount)}
                alert={item.overdue}
              />
            ))}
          </ul>
        </Block>
      )}

      {own.payments.length > 0 && (
        <Block title={`Abonos realizados (${own.payments.length})`}>
          <ul className="divide-y divide-border">
            {own.payments.map((payment) => (
              <Entry
                key={payment.id}
                title={payment.loan.concept}
                detail={`${shortDate(payment.date)} · ${payment.loan.source}`}
                amount={format(payment.amount)}
              />
            ))}
          </ul>
        </Block>
      )}

      {own.settled.length > 0 && (
        <Block title={`Ya pagados (${own.settled.length})`}>
          <ul className="divide-y divide-border">
            {own.settled.map(({ loan }) => (
              <Entry
                key={loan.id}
                title={loan.concept}
                detail={`${shortDate(loan.date)} · ${loan.source} · ${loan.category}`}
                amount={format(loan.original)}
              />
            ))}
          </ul>
        </Block>
      )}
    </section>
  );
}

function Line({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="font-mono">{value}</dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="py-4">
        <h3 className="mb-1 text-sm font-medium">{title}</h3>
        {children}
      </CardContent>
    </Card>
  );
}

function Entry({
  title,
  detail,
  amount,
  alert = false,
}: {
  title: string;
  detail: string;
  amount: string;
  alert?: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-sm">
      <span className="min-w-0">
        <span className="block truncate">{title}</span>
        <span className={cn('block text-xs', alert ? 'text-ff-red' : 'text-muted-foreground')}>
          {detail}
        </span>
      </span>
      <span className="shrink-0 font-mono">{amount}</span>
    </li>
  );
}
