import Link from 'next/link';
import { ChevronDown, Gauge } from 'lucide-react';
import { Card, CardContent, Input, Label } from '@flowfinance/ui';
import { periodLongLabel, periodStart } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { todayIn } from '@/lib/dashboard/panel/load';
import { deleteLimitAction, saveLimitAction } from '@/lib/limits/actions';
import type { LimitUsage } from '@/lib/limits/limits';
import { loadLimits, loadLimitSources } from '@/lib/limits/load';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ALERTS = [50, 70, 80, 90, 100];

const TONE = {
  ok: { bar: 'bg-ff-green', text: 'text-muted-foreground' },
  near: { bar: 'bg-ff-yellow', text: 'text-foreground' },
  over: { bar: 'bg-ff-red', text: 'text-ff-red' },
};

export default async function LimitsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from('users')
    .select('timezone')
    .eq('id', user!.id)
    .single();
  const today = todayIn(profile?.timezone);
  const [limits, sources] = await Promise.all([
    loadLimits(supabase, user!.id, today),
    loadLimitSources(supabase, user!.id),
  ]);
  const taken = new Set(limits.map((limit) => `${limit.type}:${limit.sourceId}`));
  const free = sources.filter((source) => !taken.has(source.value));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/presupuesto" className="text-sm text-muted-foreground hover:underline">
          ← Presupuesto
        </Link>
        <h1 className="mt-2 font-display text-2xl">Límites por tarjeta o cuenta</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cuánto quieres gastar al mes, como máximo, con cada una. Te avisamos en el inicio cuando
          te acerques; no bloquea ninguna compra.
        </p>
      </div>

      {limits.length > 0 ? (
        <section className="space-y-3" aria-label="Tus límites">
          <h2 className="font-display text-lg">
            {periodLongLabel(periodStart(today, 'month'), 'month')}
          </h2>
          {[...limits]
            .sort((a, b) => b.pct - a.pct)
            .map((limit) => (
              <LimitCard key={limit.id} limit={limit} />
            ))}
          <p className="text-xs text-muted-foreground">
            Cuenta lo que compraste en el mes, también para familiares o amigos. Una compra a cuotas
            cuenta completa en el mes en que la hiciste.
          </p>
        </section>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ff-blue/10">
              <Gauge className="h-6 w-6 text-ff-blue" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">Aún no tienes límites.</p>
          </CardContent>
        </Card>
      )}

      {free.length > 0 ? (
        <Card>
          <CardContent className="space-y-4 py-5">
            <h2 className="font-display text-lg">Nuevo límite</h2>
            <form action={saveLimitAction} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="source">Tarjeta o cuenta</Label>
                <select
                  id="source"
                  name="source"
                  required
                  defaultValue=""
                  className="flex h-11 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="" disabled>
                    Elige una
                  </option>
                  {free.map((source) => (
                    <option key={source.value} value={source.value}>
                      {source.label} ({source.currency})
                    </option>
                  ))}
                </select>
              </div>
              <LimitFields id="new" />
              <SubmitButton className="h-11 w-full sm:w-auto">Guardar límite</SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Primero registra una{' '}
          <Link href="/app/tarjetas/nueva" className="font-medium underline">
            tarjeta
          </Link>{' '}
          o una{' '}
          <Link href="/app/cuentas/nueva" className="font-medium underline">
            cuenta
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

function LimitCard({ limit }: { limit: LimitUsage }) {
  const money = (amount: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: limit.currency }).format(amount);
  const tone = TONE[limit.status];
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="min-w-0 truncate font-medium">{limit.source}</h3>
          <p className="shrink-0 text-sm tabular-nums">
            <span className="font-medium">{money(limit.spent)}</span>{' '}
            <span className="text-muted-foreground">de {money(limit.amount)}</span>
          </p>
        </div>
        <div
          role="progressbar"
          aria-label={`Gastado en ${limit.source}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.round(limit.pct))}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full ${tone.bar}`}
            style={{ width: `${Math.min(100, limit.pct)}%` }}
          />
        </div>
        <p className={`text-sm ${tone.text}`}>
          {limit.status === 'over'
            ? `Te pasaste por ${money(-limit.remaining)}`
            : `Te quedan ${money(limit.remaining)} (llevas ${Math.round(limit.pct)} %)`}
          {limit.family > 0 && (
            <span className="text-muted-foreground">
              {' '}
              · {money(limit.family)} fue para familiares o amigos
            </span>
          )}
        </p>
        {limit.otherCurrency > 0 && (
          <p className="text-xs text-muted-foreground">
            No incluye{' '}
            {limit.otherCurrency === 1
              ? '1 movimiento en otra moneda'
              : `${limit.otherCurrency} movimientos en otra moneda`}
            .
          </p>
        )}
        <details className="group border-t border-border pt-1">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden">
            Cambiar
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <form action={saveLimitAction} className="space-y-4 pt-2">
            <input type="hidden" name="source" value={`${limit.type}:${limit.sourceId}`} />
            <LimitFields id={limit.id} amount={limit.amount} alertPct={limit.alertPct} />
            <SubmitButton className="h-11 w-full sm:w-auto">Guardar cambios</SubmitButton>
          </form>
          <form action={deleteLimitAction} className="pt-2">
            <input type="hidden" name="id" value={limit.id} />
            <SubmitButton variant="ghost" className="h-11 w-full text-ff-red sm:w-auto">
              Quitar límite
            </SubmitButton>
          </form>
        </details>
      </CardContent>
    </Card>
  );
}

function LimitFields({
  id,
  amount,
  alertPct = 80,
}: {
  id: string;
  amount?: number;
  alertPct?: number;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`amount-${id}`}>Límite al mes</Label>
        <Input
          id={`amount-${id}`}
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          defaultValue={amount}
          required
          className="h-11"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`alert-${id}`}>Avisarme al llegar al</Label>
        <select
          id={`alert-${id}`}
          name="alert_pct"
          defaultValue={alertPct}
          className="flex h-11 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ALERTS.map((pct) => (
            <option key={pct} value={pct}>
              {pct} %
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
