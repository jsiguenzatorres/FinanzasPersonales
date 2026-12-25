import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import { periodLongLabel } from '@flowfinance/shared/utils';
import { MailSwitch } from '@/components/settings/mail-switch';
import { loadMonthlySettings, mailStatus, type Recipient } from '@/lib/monthly/recipients';
import { loadStatementLoans } from '@/lib/statements/load';
import { groupByPerson } from '@/lib/statements/people';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PlusNotice } from '@/components/plus/plus-notice';
import { isPlusLocked } from '@/lib/plans/access';

const lastSent = (recipient: Recipient | undefined) =>
  recipient?.lastSent
    ? ` · último enviado: ${periodLongLabel(`${recipient.lastSent}-01`, 'month').toLowerCase()}`
    : '';

/** Los correos que la app envía sola cada mes: al usuario y a quienes le deben. */
export default async function AutomaticMailsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ settings, recipients }, loans] = await Promise.all([
    loadMonthlySettings(supabase, user!.id),
    loadStatementLoans(supabase, user!.id),
  ]);
  const own = user!.email?.toLowerCase();
  const people = groupByPerson(loans.filter((loan) => loan.balance > 0));
  const withMail = people.flatMap((person) =>
    person.email && person.email !== own ? [{ ...person, email: person.email }] : [],
  );
  const withoutMail = people.filter((person) => !person.email);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Correos automáticos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Salen una vez al mes, en los primeros días, con lo del mes que terminó.
        </p>
      </div>

      {(await isPlusLocked(supabase)) && <PlusNotice />}

      <Card>
        <CardContent className="divide-y divide-border py-2">
          <MailSwitch
            target={{ kind: 'report' }}
            enabled={settings.report}
            label="Mi reporte mensual"
            description="Tus gastos por fuente y categoría, ingresos, quién te debe y las cuotas que vienen, en PDF. En marzo y abril te recuerda la declaración de renta."
          />
          <MailSwitch
            target={{ kind: 'statements' }}
            enabled={settings.statements}
            label="Estado de cuenta a quienes te deben"
            description="Cada persona recibe solo lo suyo, en PDF: saldo, pagos y el detalle por fuente y categoría. A ti te llega una copia."
          />
        </CardContent>
      </Card>

      {people.length > 0 && (
        <section className="space-y-3" aria-label="Personas">
          <h2 className="font-display text-lg">Quiénes lo reciben</h2>
          {withMail.length > 0 && (
            <Card>
              <CardContent className="divide-y divide-border py-2">
                {withMail.map((person) => {
                  const recipient = recipients.get(person.email);
                  const status = mailStatus(
                    person.loans.filter((loan) => loan.email === person.email),
                    recipient,
                  );
                  const loanId = person.loans.find((loan) => loan.email === person.email)!.id;
                  if (status === 'on' || status === 'off') {
                    return (
                      <MailSwitch
                        key={person.key}
                        target={{ kind: 'person', loanId }}
                        enabled={status === 'on'}
                        label={person.name}
                        description={
                          <span className="break-words">
                            {person.email}
                            {lastSent(recipient)}
                          </span>
                        }
                      />
                    );
                  }
                  return (
                    <div key={person.key} className="py-3">
                      <p className="font-medium">{person.name}</p>
                      <p className="break-words text-sm text-muted-foreground">{person.email}</p>
                      <p className="mt-1 text-sm">
                        {status === 'unsubscribed'
                          ? 'Pidió no recibirlo.'
                          : 'No le llega: los avisos por correo de sus préstamos están apagados.'}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
          {withoutMail.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Sin correo registrado: {withoutMail.map((person) => person.name).join(', ')}. Agrégalo
              al editar el préstamo para que lo reciban.
            </p>
          )}
          <Link
            href="/app/prestamos?ver=personas"
            className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
          >
            Ver los estados de cuenta
          </Link>
        </section>
      )}
    </div>
  );
}
