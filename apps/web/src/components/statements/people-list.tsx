import Link from 'next/link';
import { AlertTriangle, ChevronRight, Mail } from 'lucide-react';
import { loadStatementLoans } from '@/lib/statements/load';
import { groupByPerson } from '@/lib/statements/people';
import { buildStatement } from '@/lib/statements/statement';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { todayIn } from '@flowfinance/shared/utils';

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);

/** Quién debe y cuánto, sumando sus préstamos familiares y sus préstamos con interés. Cada persona abre su estado de cuenta. */
export async function PeopleList() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const loans = await loadStatementLoans(supabase, user!.id).catch(() => null);
  if (!loans) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
        No se pudieron cargar las personas. Recarga la página para intentarlo de nuevo.
      </p>
    );
  }
  const today = todayIn(null);
  const people = groupByPerson(loans)
    .map((person) => ({ ...person, statement: buildStatement(person.name, person.loans, today) }))
    .sort((a, b) => owed(b.statement) - owed(a.statement));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Toca a una persona para ver su estado de cuenta y enviárselo en PDF.
      </p>
      <ul className="overflow-hidden rounded-xl border border-border bg-card">
        {people.map(({ key, name, email, loans: own, statement }) => (
          <li key={key} className="border-t border-border first:border-t-0">
            <Link
              href={`/app/prestamos/estado-de-cuenta/${own[0]!.id}`}
              className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{name}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  {own.length} {own.length === 1 ? 'préstamo' : 'préstamos'}
                  {email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      con correo
                    </span>
                  )}
                  {statement.currencies.some((c) => c.overdue > 0) && (
                    <span className="inline-flex items-center gap-1 text-ff-red">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      vencido
                    </span>
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right">
                {statement.currencies.map((c) => (
                  <span key={c.currency} className="block">
                    <span className="block font-mono text-sm">{money(c.pending, c.currency)}</span>
                    <span className="block text-xs text-muted-foreground">
                      abonó {money(c.paid, c.currency)}
                    </span>
                  </span>
                ))}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const owed = (statement: { currencies: { pending: number }[] }) =>
  Math.max(0, ...statement.currencies.map((c) => c.pending));
