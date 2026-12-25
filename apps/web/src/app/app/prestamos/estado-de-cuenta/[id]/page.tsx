import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExportButton } from '@/components/export-button';
import { MailLine } from '@/components/statements/mail-line';
import { StatementView } from '@/components/statements/statement-view';
import { todayIn } from '@/lib/dashboard/panel/load';
import { loadMonthlySettings } from '@/lib/monthly/recipients';
import { loadStatementLoans } from '@/lib/statements/load';
import { groupByPerson } from '@/lib/statements/people';
import { longDate, statementReport } from '@/lib/statements/report';
import { buildStatement } from '@/lib/statements/statement';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Estado de cuenta de una persona. La dirección lleva el id de uno de sus préstamos y no su nombre, para que no quede en
 * el historial del navegador a quién se le presta.
 */
export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [loans, { data: profile }, monthly] = await Promise.all([
    loadStatementLoans(supabase, user!.id),
    supabase.from('users').select('display_name, timezone').eq('id', user!.id).single(),
    loadMonthlySettings(supabase, user!.id),
  ]);
  const person = groupByPerson(loans).find((p) => p.loans.some((loan) => loan.id === id));
  if (!person) notFound();

  const lender = profile?.display_name?.trim() || 'quien te prestó';
  const statement = buildStatement(person.name, person.loans, todayIn(profile?.timezone));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/app/prestamos?ver=personas"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Personas
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl">{person.name}</h1>
            <p className="text-sm text-muted-foreground">
              Estado de cuenta al {longDate(statement.cut)}
            </p>
          </div>
          <ExportButton report={statementReport(statement, lender)} />
        </div>
      </div>
      <MailLine person={person} {...monthly} />
      <StatementView statement={statement} lender={lender} />
    </div>
  );
}
