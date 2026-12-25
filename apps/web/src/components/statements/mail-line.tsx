import Link from 'next/link';
import { Mail } from 'lucide-react';
import { mailStatus, type MonthlySettings, type Recipient } from '@/lib/monthly/recipients';
import type { StatementPerson } from '@/lib/statements/people';

/** Si a esta persona le llega su estado de cuenta cada mes, y qué falta si no. */
export function MailLine({
  person,
  settings,
  recipients,
}: {
  person: StatementPerson;
  settings: MonthlySettings;
  recipients: ReadonlyMap<string, Recipient>;
}) {
  const withMail = person.loans.filter((loan) => loan.email !== null);
  const left = person.loans.length - withMail.length;
  const status = person.email ? mailStatus(withMail, recipients.get(person.email)) : null;
  const text = !status
    ? 'Agrega su correo al editar el préstamo y le enviaremos este estado cada mes.'
    : status === 'unsubscribed'
      ? 'Pidió no recibir su estado de cuenta por correo.'
      : status === 'muted'
        ? 'No le llega por correo: los avisos de sus préstamos están apagados.'
        : status === 'off' || !settings.statements
          ? 'El envío mensual por correo está apagado.'
          : 'Lo recibe por correo al empezar cada mes.';

  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {text}{' '}
        {status && left > 0 && (
          <>
            {left === 1
              ? 'Un préstamo sin correo no va incluido.'
              : `${left} préstamos sin correo no van incluidos.`}{' '}
          </>
        )}
        <Link
          href="/app/configuracion/correos"
          className="font-medium text-foreground underline underline-offset-4"
        >
          Correos automáticos
        </Link>
      </span>
    </p>
  );
}
