import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { RefreshCw } from 'lucide-react';
import { uuidSchema } from '@flowfinance/shared/schemas';
import { todayIn } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { saveRepeatAction } from '@/lib/repeats/actions';
import { scheduleOf } from '@/lib/repeats/build';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ScheduleFields } from '../schedule-fields';

export default async function NewRepeatPage({
  searchParams,
}: {
  searchParams: Promise<{ gasto?: string | string[]; ingreso?: string | string[] }>;
}) {
  const { gasto, ingreso } = await searchParams;
  const id = uuidSchema.safeParse(ingreso ?? gasto);

  if (!id.success) {
    return (
      <div className="mx-auto max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>Nuevo movimiento fijo</CardTitle>
            <CardDescription>
              Anota el primero como siempre y marca «Se repite». Si ya lo tienes anotado, ábrelo y
              toca «Que se repita».
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/app/gastos/nuevo?repetir=1">Es un gasto</Link>
            </Button>
            <Button asChild>
              <Link href="/app/ingresos/nueva?repetir=1">Es un ingreso</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();
  const isIncome = ingreso !== undefined;
  const movement = isIncome
    ? await supabase
        .from('income_entries')
        .select('source_name, net_amount, currency, income_date, recurring_id, goal_allocation')
        .eq('id', id.data)
        .is('deleted_at', null)
        .maybeSingle()
        .then(
          ({ data }) =>
            data && {
              name: data.source_name,
              amount: data.net_amount,
              currency: data.currency,
              date: data.income_date,
              recurring_id: data.recurring_id,
              note:
                Object.keys(data.goal_allocation ?? {}).length > 0
                  ? 'El reparto a tus metas no se repite: hazlo cada vez que te paguen.'
                  : null,
            },
        )
    : await supabase
        .from('transactions')
        .select(
          'merchant_name, description, amount, currency, transaction_date, recurring_id, collab_space_id',
        )
        .eq('id', id.data)
        .in('kind', ['expense', 'cc_charge'])
        .is('deleted_at', null)
        .maybeSingle()
        .then(
          ({ data }) =>
            data && {
              name: data.merchant_name || data.description || 'Gasto',
              amount: data.amount,
              currency: data.currency,
              date: data.transaction_date,
              recurring_id: data.recurring_id,
              note: data.collab_space_id
                ? 'Los próximos se anotan como gasto personal, no en el espacio compartido.'
                : null,
            },
        );
  if (!movement) {
    redirect('/app/fijos?error=' + encodeURIComponent('No se encontró ese movimiento.'));
  }

  const { data: existing } = movement.recurring_id
    ? await supabase.from('recurrings').select('*').eq('id', movement.recurring_id).maybeSingle()
    : { data: null };
  const amount = new Intl.NumberFormat('es-SV', {
    style: 'currency',
    currency: movement.currency,
  }).format(movement.amount);

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <RefreshCw className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>{existing ? 'Actualizar los próximos' : 'Que se repita'}</CardTitle>
          <CardDescription>
            {movement.name} · {amount} · {movement.date}.{' '}
            {existing
              ? 'Los próximos usarán estos datos.'
              : 'Este ya quedó anotado; aquí eliges los que siguen.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={saveRepeatAction} className="space-y-4">
            <input type="hidden" name="movement" value={isIncome ? 'ingreso' : 'gasto'} />
            <input type="hidden" name="movement_id" value={id.data} />
            <input type="hidden" name="repeat_id" value={randomUUID()} />
            <ScheduleFields
              from={movement.date}
              today={todayIn(null)}
              current={
                existing
                  ? {
                      frequency: scheduleOf(existing).frequency,
                      next: existing.next_run_date,
                      end: existing.end_date,
                      auto: existing.auto_create,
                    }
                  : undefined
              }
            />
            {movement.note && <p className="text-xs text-muted-foreground">{movement.note}</p>}
            <div className="flex gap-2">
              <SubmitButton className="flex-1">Guardar</SubmitButton>
              <Button asChild variant="outline">
                <Link href={isIncome ? '/app/ingresos' : '/app/gastos'}>Ahora no</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
