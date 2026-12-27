import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { isIsoDate, todayIn } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { undoStatementAction } from '@/lib/accounts/statement-actions';
import { loadStatement } from '@/lib/accounts/statement-data';
import { shortDate } from '@/lib/reports/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { StatementForm } from './statement-form';

export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ desde?: string; hasta?: string }>;
}) {
  const [{ id }, { desde, hasta }] = await Promise.all([params, searchParams]);
  const supabase = await createSupabaseServerClient();
  const { data: account } = await supabase
    .from('accounts')
    .select('id, name, currency, balance')
    .eq('id', id)
    .eq('is_archived', false)
    .maybeSingle();
  if (!account) notFound();

  const today = todayIn(null);
  const to = validDate(hasta, today) ?? today;
  const from = validDate(desde, to) ?? `${to.slice(0, 8)}01`;

  const [{ candidates, done, appBalance }, { count: older }, { data: last }] = await Promise.all([
    loadStatement(supabase, account, from, to),
    supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', id)
      .eq('status', 'cleared')
      .is('deleted_at', null)
      .lt('transaction_date', from),
    supabase
      .from('transactions')
      .select('posted_at')
      .eq('account_id', id)
      .eq('status', 'reconciled')
      .not('posted_at', 'is', null)
      .order('posted_at', { ascending: false })
      .limit(1),
  ]);
  const batch = last?.[0]?.posted_at ?? null;
  const { count: inBatch } = batch
    ? await supabase
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', id)
        .eq('status', 'reconciled')
        .eq('posted_at', batch)
    : { count: 0 };

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-show-amounts="">
      <div>
        <Link href="/app/cuentas" className="text-sm text-muted-foreground hover:underline">
          ← Cuentas
        </Link>
        <h1 className="mt-2 font-display text-2xl">Conciliar con el banco</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {account.name}: compara los movimientos con tu estado de cuenta. No cambia saldos.
        </p>
      </div>

      <Card>
        <CardContent className="py-4">
          <form className="flex flex-wrap items-end gap-3" key={`${from}${to}`}>
            <div className="space-y-1">
              <Label htmlFor="desde">Desde</Label>
              <Input id="desde" name="desde" type="date" defaultValue={from} max={today} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hasta">Hasta (fecha de corte)</Label>
              <Input id="hasta" name="hasta" type="date" defaultValue={to} max={today} />
            </div>
            <Button type="submit" variant="outline">
              Ver
            </Button>
          </form>
          {!!older && (
            <p className="mt-2 text-xs text-muted-foreground">
              Hay {older} anteriores sin conciliar: se dan por incluidos en el saldo del banco. Para
              revisarlos, pon una fecha «Desde» más antigua.
            </p>
          )}
        </CardContent>
      </Card>

      <StatementForm
        key={`${from}${to}${candidates.length}`}
        account={account}
        from={from}
        to={to}
        today={today}
        appBalance={appBalance}
        candidates={candidates}
        done={done}
      />

      {batch && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
            <p>
              Última conciliación: {inBatch} el {shortDate(todayIn(null, new Date(batch)))}.
            </p>
            <form action={undoStatementAction}>
              <input type="hidden" name="account_id" value={account.id} />
              <input type="hidden" name="batch" value={batch} />
              <SubmitButton variant="outline" size="sm">
                Deshacer
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** La fecha de la dirección, si existe y no pasa de `max`. */
function validDate(value: string | undefined, max: string): string | null {
  return value && isIsoDate(value) && value <= max ? value : null;
}
