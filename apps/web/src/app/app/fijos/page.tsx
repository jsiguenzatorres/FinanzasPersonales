import Link from 'next/link';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { RefreshCw } from 'lucide-react';
import { todayIn } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import {
  confirmRepeatAction,
  deleteRepeatAction,
  skipRepeatAction,
  toggleRepeatAction,
} from '@/lib/repeats/actions';
import { REPEAT_KINDS, amountIsFixed, scheduleOf, type RepeatRow } from '@/lib/repeats/build';
import { findBlocked, postDueRepeats } from '@/lib/repeats/post';
import { REPEAT_LABELS, monthlyAmount } from '@/lib/repeats/schedule';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);
const dateLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('es-SV', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export default async function RepeatsPage() {
  const supabase = await createSupabaseServerClient();
  const today = todayIn(null);
  await postDueRepeats(supabase, today);
  const { data } = await supabase
    .from('recurrings')
    .select('*')
    .in('kind', REPEAT_KINDS)
    .order('next_run_date', { ascending: true })
    .order('id');
  const repeats = data ?? [];
  const active = repeats.filter((r) => r.is_active);
  const pending = active.filter((r) => r.next_run_date <= today);
  const paused = repeats.filter((r) => !r.is_active);
  const blocked = await findBlocked(supabase, active).catch(() => new Map<string, string>());

  const totals = new Map<string, { in: number; out: number }>();
  for (const row of active) {
    const total = totals.get(row.currency) ?? { in: 0, out: 0 };
    total[row.kind === 'income' ? 'in' : 'out'] += monthlyAmount(
      row.amount,
      scheduleOf(row).frequency,
    );
    totals.set(row.currency, total);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Movimientos fijos</h1>
          <p className="text-sm text-muted-foreground">Lo que se repite, sin anotarlo cada vez</p>
        </div>
        <Button asChild>
          <Link href="/app/fijos/nuevo">+ Nuevo</Link>
        </Button>
      </div>

      {repeats.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="animate-empty-breathe flex h-12 w-12 items-center justify-center rounded-full bg-ff-blue/10">
              <RefreshCw className="h-6 w-6 text-ff-blue" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Tu salario, el alquiler, la colegiatura… Anótalos una vez y la app los repite.
            </p>
          </CardContent>
        </Card>
      )}

      {[...totals].map(([currency, total]) => (
        <p key={currency} className="text-sm text-muted-foreground">
          Al mes, más o menos: entran{' '}
          <span className="font-mono text-ff-green">{money(total.in, currency)}</span> y salen{' '}
          <span className="font-mono text-ff-red">{money(total.out, currency)}</span>.
        </p>
      ))}

      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">Por anotar</h2>
          {pending.map((row) => (
            <Card key={row.id} className="border-ff-yellow/40">
              <CardContent className="space-y-3 py-4">
                <Heading row={row} detail={`Tocaba el ${dateLabel(row.next_run_date)}`} />
                {blocked.has(row.id) ? (
                  <p className="text-sm text-ff-yellow">
                    {blocked.get(row.id)}{' '}
                    <Link href={`/app/fijos/${row.id}/editar`} className="underline">
                      Elige otra
                    </Link>
                    .
                  </p>
                ) : (
                  <form
                    action={confirmRepeatAction}
                    data-show-amounts=""
                    className="flex flex-wrap items-end gap-3"
                  >
                    <input type="hidden" name="repeat_id" value={row.id} />
                    <input type="hidden" name="due" value={row.next_run_date} />
                    {!amountIsFixed(row) && (
                      <div className="space-y-1.5">
                        <Label htmlFor={`amount_${row.id}`}>Monto</Label>
                        <Input
                          id={`amount_${row.id}`}
                          name="amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          defaultValue={row.amount}
                          className="w-28"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor={`date_${row.id}`}>Fecha</Label>
                      <Input
                        id={`date_${row.id}`}
                        name="date"
                        type="date"
                        required
                        max={today}
                        defaultValue={row.next_run_date}
                        className="w-40"
                      />
                    </div>
                    <SubmitButton>Anotar</SubmitButton>
                    <Button
                      type="submit"
                      variant="ghost"
                      formAction={skipRepeatAction}
                      formNoValidate
                    >
                      Saltar esta vez
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">Activos</h2>
          {active.map((row) => (
            <RepeatCard key={row.id} row={row} problem={blocked.get(row.id)} />
          ))}
        </section>
      )}

      {paused.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">En pausa</h2>
          {paused.map((row) => (
            <RepeatCard key={row.id} row={row} />
          ))}
        </section>
      )}
    </div>
  );
}

function Heading({ row, detail }: { row: RepeatRow; detail: string }) {
  const isIncome = row.kind === 'income';
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate font-medium">{row.name}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
      <p className={`shrink-0 font-mono ${isIncome ? 'text-ff-green' : 'text-ff-red'}`}>
        {isIncome ? '+' : '−'}
        {money(row.amount, row.currency)}
      </p>
    </div>
  );
}

function RepeatCard({ row, problem }: { row: RepeatRow; problem?: string }) {
  const { frequency } = scheduleOf(row);
  const detail = [
    REPEAT_LABELS[frequency],
    row.is_active ? `próximo: ${dateLabel(row.next_run_date)}` : null,
    row.auto_create ? 'se anota solo' : 'te pregunta antes',
    row.end_date ? `termina: ${dateLabel(row.end_date)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <Heading row={row} detail={detail} />
        {problem && <p className="text-sm text-ff-yellow">{problem} Edítalo para elegir otra.</p>}
        <form className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input type="hidden" name="repeat_id" value={row.id} />
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/fijos/${row.id}/editar`}>Editar</Link>
          </Button>
          <Button type="submit" variant="ghost" size="sm" formAction={toggleRepeatAction}>
            {row.is_active ? 'Pausar' : 'Reanudar'}
          </Button>
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            className="text-ff-red"
            formAction={deleteRepeatAction}
          >
            Eliminar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
