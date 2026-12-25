import Link from 'next/link';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { Banknote } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { registerPaymentAction } from '@/lib/credit-cards/actions';
import { minimumPayment } from '@/lib/credit-cards/payment';
import { loadCurrentDue } from '@/lib/credit-cards/statement';
import { fetchActivePlans, todayIso } from '@/lib/installments/queries';
import { postDueInterest } from '@/lib/installments/interest';
import { dueNow, pendingToBill, todayIn } from '@flowfinance/shared/utils';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { withAccountLabels } from '@/lib/accounts/account-code';

export default async function CardPaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  // El interés que el banco facturó en el último corte se registra ANTES de leer el saldo.
  await postDueInterest(supabase, todayIso());

  const [{ data: card }, { data: accounts }] = await Promise.all([
    supabase.from('credit_cards').select('*').eq('id', id).single(),
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at', { ascending: true }),
  ]);

  if (!card) {
    return <p className="text-muted-foreground">Tarjeta no encontrada.</p>;
  }

  if (card.card_type === 'debit') {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <p className="text-muted-foreground">
          {card.bank_name} {card.card_name} es una tarjeta de débito: no se paga, porque cada compra ya
          salió de su cuenta.
        </p>
        <Link href="/app/tarjetas" className="text-sm underline">
          Volver a tarjetas
        </Link>
      </div>
    );
  }

  // Lo que el banco cobra de verdad: el saldo menos las cuotas que todavía no factura.
  const today = todayIso();
  const [plans, currentDue] = await Promise.all([
    fetchActivePlans(supabase, [card.id]),
    loadCurrentDue(supabase, [card.id], today),
  ]);
  // Con el estado de cuenta registrado manda lo que dice el banco; sin él, se calcula con los movimientos.
  const fromBank = currentDue.get(card.id);
  const pending = pendingToBill(plans, today);
  const estimated = dueNow(card.current_balance, plans, today);
  const paymentNoInterest = fromBank ? fromBank.total : estimated;
  const minimum = fromBank ? fromBank.minimum : minimumPayment(estimated, card.min_payment_pct);
  const shortDate = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
    });
  const money = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: card.currency }).format(n);

  const accountOptions = withAccountLabels(accounts);

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
            <Banknote className="h-5 w-5 text-ff-green" aria-hidden="true" />
          </div>
          <CardTitle>
            Registrar pago — {card.bank_name} {card.card_name}
          </CardTitle>
          <CardDescription>
            Saldo actual:{' '}
            {new Intl.NumberFormat('es-SV', { style: 'currency', currency: card.currency }).format(
              card.current_balance,
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">

          <div className="rounded-md border border-border bg-card px-4 py-3 text-sm">
            <p>
              Para no generar intereses:{' '}
              <span className="font-mono text-ff-green">
                {new Intl.NumberFormat('es-SV', { style: 'currency', currency: card.currency }).format(
                  paymentNoInterest,
                )}
              </span>
            </p>
            <p>
              Pago mínimo:{' '}
              <span className="font-mono text-ff-yellow">{money(minimum)}</span>
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {fromBank
                ? `Según tu estado de cuenta del ${shortDate(fromBank.statement.cut_date)}, menos lo que ya pagaste. Vence el ${shortDate(fromBank.statement.due_date)}. `
                : 'Calculado con tus movimientos. '}
              <Link href={`/app/tarjetas/${card.id}/estado`} className="underline underline-offset-4">
                {fromBank ? 'Ver o corregir' : 'Registrar el estado de cuenta del banco'}
              </Link>
            </p>
            {pending > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Tu saldo incluye {money(pending)} de compras a cuotas que el banco todavía
                no factura: se cobran en sus próximos cortes, no ahora.
              </p>
            )}
          </div>

          <form action={registerPaymentAction} className="space-y-4">
            <input type="hidden" name="card_id" value={card.id} />

            <div className="space-y-1.5">
              <Label htmlFor="amount">Monto a pagar</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                defaultValue={paymentNoInterest > 0 ? paymentNoInterest.toFixed(2) : ''}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account_id">Cuenta de origen</Label>
              <select
                id="account_id"
                name="account_id"
                required
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
              {accountOptions.length === 0 && (
                <p className="text-xs text-ff-red">
                  No tienes cuentas activas. Crea una primero en Cuentas.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payment_date">Fecha de pago</Label>
              <Input
                id="payment_date"
                name="payment_date"
                type="date"
                required
                defaultValue={todayIn(null)}
              />
            </div>

            <SubmitButton className="w-full" disabled={accountOptions.length === 0}>
              Registrar pago
            </SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
