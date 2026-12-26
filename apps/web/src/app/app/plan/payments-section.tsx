import Link from 'next/link';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { requestRefundAction } from '@/lib/payments/actions';
import { PERIODS, PROVIDER_NAMES, REFUND_DAYS, type PeriodId } from '@/lib/payments/config';
import { longDate } from '@/lib/payments/mail';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Los botones de pagar (si hay con qué) y lo que la persona ya pagó o tiene en revisión. */
export async function PaymentsSection({ supabase, userId, canPay }: { supabase: Client; userId: string; canPay: boolean }) {
  const [{ data: payments }, { data: orders }] = await Promise.all([
    supabase
      .from('plan_payments')
      .select('id, provider, months, amount, created_at, covers_until, refund_requested_at, refunded_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(12),
    // Las de tarjeta que se quedaron a medias no se muestran: no son pagos.
    supabase
      .from('plan_orders')
      .select('id, status, amount, note, created_at')
      .eq('user_id', userId)
      .eq('provider', 'transfer')
      .neq('status', 'paid')
      .order('created_at', { ascending: false })
      .limit(3),
  ]);
  if (!canPay && !payments?.length && !orders?.length) return null;
  const refundSince = Date.now() - REFUND_DAYS * 86_400_000;

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <CardTitle className="text-base">Pagos de Plus</CardTitle>
        <CardDescription>Se paga por adelantado y no se renueva solo.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {canPay && (
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PERIODS) as PeriodId[]).map((id) => (
              <Button key={id} asChild variant={id === 'anual' ? 'default' : 'outline'} className="flex-1">
                <Link href={`/app/plan/pagar?periodo=${id}`}>
                  Pagar {PERIODS[id].label} · ${PERIODS[id].amount.toFixed(2)}
                </Link>
              </Button>
            ))}
          </div>
        )}

        {orders?.map((o) => (
          <p key={o.id} className="rounded-lg border border-border px-3 py-2 text-muted-foreground">
            Transferencia de ${Number(o.amount).toFixed(2)} del {longDate(o.created_at)}:{' '}
            {o.status === 'pending' ? 'en revisión.' : `no confirmada. ${o.note ?? ''}`}
          </p>
        ))}

        {payments?.length ? (
          <ul className="divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="space-y-1.5 py-2">
                <div className="flex justify-between gap-3">
                  <span>
                    {PROVIDER_NAMES[p.provider] ?? p.provider} · {p.months} {p.months === 1 ? 'mes' : 'meses'}
                  </span>
                  <span className="shrink-0 font-mono">{p.amount === null ? 'Sin costo' : `$${Number(p.amount).toFixed(2)}`}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {longDate(p.created_at)}
                  {p.refunded_at
                    ? ' · Devuelto'
                    : p.refund_requested_at
                      ? ' · Devolución pedida'
                      : ` · Cubre hasta el ${longDate(p.covers_until)}`}
                </p>
                {p.amount !== null && !p.refunded_at && !p.refund_requested_at && Date.parse(p.created_at) >= refundSince && (
                  <form action={requestRefundAction}>
                    <input type="hidden" name="payment_id" value={p.id} />
                    <SubmitButton variant="outline" size="sm">
                      Pedir devolución
                    </SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
