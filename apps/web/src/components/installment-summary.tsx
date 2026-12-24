import Link from 'next/link';
import { planInterest, planProgress } from '@flowfinance/shared/utils';
import type { InstallmentPlan } from '@/lib/installments/queries';

function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Resumen de una compra a cuotas: «Financiado en 3 cuotas de $30 sin intereses con [tarjeta]; faltan 2». Con
 * intereses dice la tasa y cuánto interés lleva facturado y cuánto falta. Lo usan el detalle del gasto y el del
 * préstamo familiar entregado con tarjeta. Es solo de lectura.
 */
export function InstallmentSummary({
  plan,
  cardLabel,
  currency,
  today,
}: {
  plan: InstallmentPlan;
  /** «Banco Tarjeta»; vacío si la tarjeta ya no se encuentra. */
  cardLabel: string;
  currency: string;
  today: string;
}) {
  const money = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const withInterest = plan.interest_rate_annual > 0;
  const headline = `${plan.installments_count} cuotas de ${money(plan.installment_amount)} ${
    withInterest ? `al ${plan.interest_rate_annual} % anual` : 'sin intereses'
  }${cardLabel ? ` con ${cardLabel}` : ''}`;

  if (plan.status === 'cancelled') {
    return (
      <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
        Estaba financiado en {headline}. Las cuotas se cancelaron: todo el saldo se cobra junto.
      </p>
    );
  }

  const progress = planProgress(plan, today);
  const interest = withInterest ? planInterest(plan, today) : null;
  return (
    <div className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
      <p>
        Financiado en {headline}
        {progress.completed
          ? '; ya se facturaron todas.'
          : `; faltan ${progress.remaining} por facturar (${money(progress.pending_amount)}${
              withInterest ? ' de capital' : ''
            }).`}
      </p>
      {interest && (
        <p>
          Intereses: {money(interest.billed)} ya facturados de {money(interest.total)} en total.
        </p>
      )}
      {!progress.completed && progress.next_billing_date && (
        <p>
          Próxima cuota: {longDate(progress.next_billing_date)}
          {progress.next_amount !== null ? ` (${money(progress.next_amount)})` : ''}.{' '}
          <Link href="/app/tarjetas" className="underline">
            Ver en Tarjetas
          </Link>
        </p>
      )}
      {/* Con intereses solo se edita antes del primer corte: después ya hay interés registrado en la tarjeta. */}
      {(!withInterest || progress.billed === 0) && (
        <p>
          <Link href={`/app/tarjetas/planes/${plan.id}/editar`} className="underline">
            Editar cuotas
          </Link>
        </p>
      )}
    </div>
  );
}
