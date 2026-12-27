import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { todayIn } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { withAccountLabels } from '@/lib/accounts/account-code';
import { editRepeatAction } from '@/lib/repeats/actions';
import { amountIsFixed, scheduleOf } from '@/lib/repeats/build';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ScheduleFields } from '../../schedule-fields';

export default async function EditRepeatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: repeat } = await supabase.from('recurrings').select('*').eq('id', id).maybeSingle();
  if (!repeat) notFound();

  const byCard = repeat.kind === 'cc_charge';
  const places = byCard
    ? await supabase
        .from('credit_cards')
        .select('id, bank_name, card_name')
        .eq('status', 'active')
        .eq('card_type', 'credit')
        .then(({ data }) =>
          (data ?? []).map((c) => ({ id: c.id, label: `${c.bank_name} ${c.card_name}` })),
        )
    : repeat.card_id
      ? []
      : await supabase
          .from('accounts')
          .select('id, name, currency, account_number_mask')
          .eq('is_archived', false)
          .order('created_at', { ascending: true })
          .then(({ data }) =>
            withAccountLabels(data).map((a) => ({ id: a.id, label: `${a.name} (${a.currency})` })),
          );
  const place = byCard ? repeat.card_id : repeat.account_id;
  const fixed = amountIsFixed(repeat);

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/app/fijos" className="text-sm text-muted-foreground hover:underline">
        ← Movimientos fijos
      </Link>
      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle>Editar movimiento fijo</CardTitle>
          <CardDescription>
            Los cambios valen para los próximos, no para los ya anotados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={editRepeatAction} className="space-y-4">
            <input type="hidden" name="repeat_id" value={repeat.id} />
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required maxLength={100} defaultValue={repeat.name} />
            </div>
            {fixed ? (
              <p className="text-xs text-muted-foreground">
                Este ingreso lleva descuentos. Para cambiar el monto, corrige el último en Ingresos
                y toca «Actualizar los próximos con estos datos».
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="amount">Monto ({repeat.currency})</Label>
                <Input
                  id="amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  defaultValue={repeat.amount}
                />
              </div>
            )}
            {places.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="place_id">{byCard ? 'Tarjeta' : 'Cuenta'}</Label>
                <select
                  id="place_id"
                  name="place_id"
                  required
                  defaultValue={places.some((p) => p.id === place) ? place! : ''}
                  className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="" disabled>
                    Elige una
                  </option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <ScheduleFields
              from={repeat.next_run_date}
              today={todayIn(null)}
              current={{
                frequency: scheduleOf(repeat).frequency,
                next: repeat.next_run_date,
                end: repeat.end_date,
                auto: repeat.auto_create,
              }}
            />
            <SubmitButton className="w-full">Guardar cambios</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
