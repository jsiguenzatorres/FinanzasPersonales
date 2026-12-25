import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { FileText } from 'lucide-react';
import { todayIn } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { postDueInterest } from '@/lib/installments/interest';
import { todayIso } from '@/lib/installments/queries';
import {
  dueAtCut,
  fetchMovementsAfter,
  fetchStatements,
  lastCutDate,
  proposedDueDate,
} from '@/lib/credit-cards/statement';
import {
  deleteCardStatementAction,
  saveCardStatementAction,
} from '@/lib/credit-cards/statement-actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export default async function CardStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ corte?: string }>;
}) {
  const [{ id }, { corte }] = await Promise.all([params, searchParams]);
  const supabase = await createSupabaseServerClient();
  const today = todayIso();
  await postDueInterest(supabase, today);

  const { data: card } = await supabase.from('credit_cards').select('*').eq('id', id).maybeSingle();
  if (!card || card.card_type === 'debit' || !card.cut_day || !card.payment_due_day) notFound();

  const cutDate =
    corte && ISO_DATE.test(corte) && corte <= today ? corte : lastCutDate(card.cut_day, today);
  const statements = await fetchStatements(supabase, [card.id]);
  const existing = statements.find((s) => s.cut_date === cutDate);
  const money = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: card.currency }).format(n);

  // Antes de registrar la tarjeta la app no tenía movimientos: no hay con qué comparar.
  const comparable = existing && cutDate > todayIn(null, new Date(card.created_at));
  let own: number | null = null;
  if (comparable) {
    const [movements, { data: plans }] = await Promise.all([
      fetchMovementsAfter(supabase, [card.id], cutDate),
      supabase
        .from('cc_installment_plans')
        .select(
          'total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status',
        )
        .eq('card_id', card.id)
        .neq('status', 'cancelled'),
    ]);
    own = dueAtCut(card.current_balance, movements, plans ?? [], cutDate);
  }
  const difference =
    own === null || !existing ? 0 : Math.round((existing.payment_no_interest - own) * 100) / 100;

  const amountField = (name: string, label: string, value: number | undefined, hint?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        required
        defaultValue={value === undefined ? undefined : value.toFixed(2)}
        placeholder="0.00"
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-md space-y-6">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <FileText className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>
            Estado de cuenta — {card.bank_name} {card.card_name}
          </CardTitle>
          <CardDescription>
            Copia lo que dice el banco. Los intereses y comisiones que falten se suman a tu deuda.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {own !== null && existing && (
            <div className="rounded-md border border-border px-4 py-3 text-sm">
              {difference === 0 ? (
                <p>Cuadra con tus registros: {money(own)} al corte.</p>
              ) : (
                <>
                  <p>
                    El banco cobra{' '}
                    <span className="font-mono">{money(existing.payment_no_interest)}</span> y tus
                    registros suman <span className="font-mono">{money(own)}</span>.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {difference > 0
                      ? `Faltan ${money(difference)}: puede ser una compra sin registrar.`
                      : `Sobran ${money(-difference)}: puede ser un pago o un reembolso sin registrar, o una compra que el banco cobrará en el próximo corte.`}
                  </p>
                </>
              )}
            </div>
          )}

          {/* La clave vuelve a llenar el formulario al cambiar de corte. */}
          <form
            key={`${cutDate}-${existing?.id ?? 'nuevo'}`}
            action={saveCardStatementAction}
            className="space-y-4"
          >
            <input type="hidden" name="card_id" value={card.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cut_date">Fecha de corte</Label>
                <Input
                  id="cut_date"
                  name="cut_date"
                  type="date"
                  required
                  max={today}
                  defaultValue={cutDate}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="due_date">Fecha límite de pago</Label>
                <Input
                  id="due_date"
                  name="due_date"
                  type="date"
                  required
                  defaultValue={
                    existing?.due_date ?? proposedDueDate(cutDate, card.payment_due_day)
                  }
                />
              </div>
            </div>
            {amountField('payment_no_interest', 'Pago de contado', existing?.payment_no_interest)}
            {amountField('minimum_payment', 'Pago mínimo', existing?.minimum_payment)}
            {amountField(
              'interest',
              'Intereses cobrados',
              existing?.interest_charged ?? 0,
              'El total del corte, incluidos los de compras a cuotas: los que ya estén registrados no se repiten.',
            )}
            {amountField(
              'fees',
              'Comisiones y recargos',
              existing?.fees_charged ?? 0,
              'Membresía, seguro o mora. Si ya los registraste como gasto con esta tarjeta, déjalo en 0.',
            )}
            <SubmitButton className="w-full">
              {existing ? 'Guardar cambios' : 'Guardar'}
            </SubmitButton>
          </form>
          <Link
            href={`/app/tarjetas/${card.id}/pago`}
            className="inline-flex min-h-10 items-center text-sm underline underline-offset-4"
          >
            Registrar un pago
          </Link>
        </CardContent>
      </Card>

      {statements.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg">Registrados</h2>
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            {statements.map((s, i) => (
              <li
                key={s.id}
                className={`space-y-2 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium">{longDate(s.cut_date)}</p>
                  <p className="font-mono text-sm">{money(s.payment_no_interest)}</p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Mínimo {money(s.minimum_payment)} · intereses {money(s.interest_charged)} ·
                  comisiones {money(s.fees_charged)}
                </p>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/app/tarjetas/${card.id}/estado?corte=${s.cut_date}`}>
                      Corregir
                    </Link>
                  </Button>
                  <form action={deleteCardStatementAction}>
                    <input type="hidden" name="card_id" value={card.id} />
                    <input type="hidden" name="statement_id" value={s.id} />
                    <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                      Quitar
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
