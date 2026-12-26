import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { requireSuperadmin } from '@/lib/admin/guard';
import { legalInfo } from '@/lib/legal/info';
import { paymentsOpen } from '@/lib/payments/access';
import { approveOrderAction, markRefundedAction, rejectOrderAction } from '@/lib/payments/admin-actions';
import { PROVIDER_NAMES, transferConfig, wompiConfig } from '@/lib/payments/config';
import { longDate } from '@/lib/payments/mail';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

const money = (value: number | null) => (value === null ? 'Sin costo' : `$${Number(value).toFixed(2)}`);

export default async function AdminPaymentsPage() {
  await requireSuperadmin();
  const admin = createSupabaseAdminClient();

  const [{ data: orders }, { data: requests }, { data: payments }, open] = await Promise.all([
    admin
      .from('plan_orders')
      .select('id, user_id, provider, months, amount, claimed_reference, created_at')
      .eq('status', 'pending')
      .order('created_at')
      .limit(100),
    admin
      .from('plan_payments')
      .select('id, user_id, provider, amount, reference, created_at, refund_requested_at')
      .not('refund_requested_at', 'is', null)
      .is('refunded_at', null)
      .order('refund_requested_at'),
    admin
      .from('plan_payments')
      .select('id, user_id, provider, amount, reference, created_at, refunded_at')
      .neq('provider', 'gift')
      .order('created_at', { ascending: false })
      .limit(30),
    paymentsOpen(admin),
  ]);

  const ids = [...new Set([...(orders ?? []), ...(requests ?? []), ...(payments ?? [])].map((row) => row.user_id))];
  const { data: users } = ids.length ? await admin.from('users').select('id, email').in('id', ids) : { data: [] };
  const emails = new Map((users ?? []).map((u) => [u.id, u.email]));
  const transfers = (orders ?? []).filter((o) => o.provider === 'transfer');
  const cards = (orders ?? []).filter((o) => o.provider === 'wompi');

  const checks = [
    ['Wompi (WOMPI_APP_ID y WOMPI_API_SECRET)', Boolean(wompiConfig())],
    ['Transferencia (TRANSFER_BANK, TRANSFER_ACCOUNT, TRANSFER_HOLDER)', Boolean(transferConfig())],
    ['Textos legales publicados', Boolean(legalInfo())],
    ['NIT en los textos (LEGAL_NIT)', Boolean(legalInfo()?.nit)],
    ['Cobro abierto a los usuarios (payments_open)', open],
  ] as const;

  const row = (order: NonNullable<typeof orders>[number]) => (
    <li key={order.id} className="space-y-2 py-3">
      <p className="break-words">
        <span className="font-medium">{emails.get(order.user_id) ?? 'Usuario'}</span> · {money(order.amount)} ·{' '}
        {order.months} {order.months === 1 ? 'mes' : 'meses'} · {longDate(order.created_at)}
      </p>
      <form action={approveOrderAction} className="flex gap-2">
        <input type="hidden" name="order_id" value={order.id} />
        <Input
          name="reference"
          required
          defaultValue={order.claimed_reference ?? ''}
          placeholder={order.provider === 'wompi' ? 'Id de la transacción en Wompi' : 'Número de comprobante'}
          aria-label="Número con que consta el pago"
        />
        <SubmitButton size="sm">Aprobar</SubmitButton>
      </form>
      <form action={rejectOrderAction} className="flex gap-2">
        <input type="hidden" name="order_id" value={order.id} />
        <Input name="reason" maxLength={300} placeholder="Motivo (se le envía)" aria-label="Motivo del rechazo" />
        <SubmitButton size="sm" variant="outline">
          Rechazar
        </SubmitButton>
      </form>
    </li>
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/admin" className="text-sm text-muted-foreground underline">
          Volver a usuarios
        </Link>
        <h1 className="font-display text-2xl">Cobros</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Estado</CardTitle>
          <CardDescription>
            {open
              ? 'Los usuarios ven la opción de pagar si hay un medio configurado y los textos tienen NIT.'
              : 'Solo tú ves la opción de pagar. Sirve para probar antes de abrir el cobro.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1 text-sm">
            {checks.map(([name, ok]) => (
              <li key={name} className="flex gap-2">
                <span aria-hidden="true">{ok ? '✓' : '○'}</span>
                <span className={ok ? '' : 'text-muted-foreground'}>
                  {name}
                  <span className="sr-only">{ok ? ': listo' : ': falta'}</span>
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Transferencias por revisar ({transfers.length})</CardTitle>
          <CardDescription>Aprueba solo cuando veas el dinero en tu cuenta.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {transfers.length ? <ul className="divide-y divide-border">{transfers.map(row)}</ul> : <p className="text-muted-foreground">Nada pendiente.</p>}
        </CardContent>
      </Card>

      {requests && requests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Devoluciones pedidas ({requests.length})</CardTitle>
            <CardDescription>Devuelve el dinero primero (15 días de plazo) y luego anótalo aquí.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            <ul className="divide-y divide-border">
              {requests.map((p) => (
                <li key={p.id} className="space-y-2 py-3">
                  <p className="break-words">
                    <span className="font-medium">{emails.get(p.user_id) ?? 'Usuario'}</span> · {money(p.amount)} ·{' '}
                    {PROVIDER_NAMES[p.provider] ?? p.provider} · {p.reference} · pedida el {longDate(p.refund_requested_at!)}
                  </p>
                  <form action={markRefundedAction}>
                    <input type="hidden" name="payment_id" value={p.id} />
                    <SubmitButton size="sm">Ya devolví el dinero</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {cards.length > 0 && (
        <Card>
          <CardContent className="py-4 text-sm">
            <details>
              <summary className="cursor-pointer font-medium">Intentos con tarjeta sin confirmar ({cards.length})</summary>
              <p className="pt-2 text-muted-foreground">
                Casi siempre son personas que no terminaron. Aprueba solo si el cobro aparece en el panel de Wompi.
              </p>
              <ul className="divide-y divide-border">{cards.map(row)}</ul>
            </details>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimos pagos</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {payments?.length ? (
            <ul className="divide-y divide-border">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">
                    {emails.get(p.user_id) ?? 'Usuario'} · {money(p.amount)} · {PROVIDER_NAMES[p.provider] ?? p.provider} ·{' '}
                    {p.reference}
                    {p.refunded_at ? ' · devuelto' : ''}
                  </span>
                  {!p.refunded_at && (
                    <details className="shrink-0 text-right">
                      <summary className="cursor-pointer text-xs text-muted-foreground">Devolución</summary>
                      <form action={markRefundedAction} className="pt-1">
                        <input type="hidden" name="payment_id" value={p.id} />
                        <SubmitButton size="sm" variant="outline">
                          Ya devolví el dinero
                        </SubmitButton>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Todavía no hay pagos.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
