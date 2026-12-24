import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import { AlertCircle } from 'lucide-react';
import { ownershipOf, scopedAmount, splitLike } from '@flowfinance/shared/utils';
import { OwnershipUnavailable, ScopeTabs } from '@/components/debts/ownership';
import { loadDebtOwnership } from '@/lib/debts/ownership';
import { parseScope } from '@/lib/debts/scope';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { StrategySimulator } from './strategy-simulator';

export default async function DebtStrategyPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string }>;
}) {
  const scope = parseScope((await searchParams).de);
  const supabase = await createSupabaseServerClient();
  const [{ data: allDebts }, ownership] = await Promise.all([
    supabase
      .from('debts')
      .select(
        'id, name, current_balance, original_amount, interest_rate_annual, monthly_payment, currency',
      )
      .eq('status', 'active')
      .is('deleted_at', null),
    loadDebtOwnership(supabase),
  ]);

  const splits = new Map((allDebts ?? []).map((d) => [d.id, ownership.debt(d)]));
  const hasFamily = [...splits.values()].some((split) => split.family > 0);
  // Cada vista simula solo su parte: de una deuda compartida, la misma proporción del saldo y de la cuota.
  const toSimulator = (d: NonNullable<typeof allDebts>[number], view: typeof scope) => ({
    id: d.id,
    name: d.name,
    current_balance: scopedAmount(splits.get(d.id)!, view),
    interest_rate_annual: d.interest_rate_annual,
    monthly_payment: scopedAmount(splitLike(splits.get(d.id)!, d.monthly_payment ?? 0), view),
    currency: d.currency,
  });
  const debts = (allDebts ?? []).filter(
    (d) => scope === 'all' || scopedAmount(splits.get(d.id)!, scope) > 0,
  );
  const shared = debts.some((d) => ownershipOf(splits.get(d.id)!) === 'mixed');

  const withPayment = (debts ?? []).filter((d) => d.monthly_payment != null && d.monthly_payment > 0);
  const withoutPayment = (debts ?? []).filter((d) => !d.monthly_payment || d.monthly_payment <= 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/app/deudas" className="text-sm text-muted-foreground hover:underline">
          ← Deudas
        </Link>
        <h1 className="mt-2 font-display text-2xl">Estrategia de pago</h1>
        <p className="text-sm text-muted-foreground">
          Compara bola de nieve vs. avalancha con tus saldos actuales
        </p>
      </div>

      {(hasFamily || scope !== 'all') && (
        <div className="space-y-2">
          <ScopeTabs path="/app/deudas/estrategia" scope={scope} />
          {scope !== 'all' && shared && (
            <p className="text-xs text-muted-foreground">
              De las deudas compartidas se simula solo esa parte del saldo y de la cuota.
            </p>
          )}
        </div>
      )}
      {!ownership.complete && <OwnershipUnavailable />}

      {withoutPayment.length > 0 && (
        <p className="flex items-center gap-2 rounded-xl border border-ff-yellow/25 bg-ff-yellow/10 px-4 py-3 text-sm text-ff-yellow">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {withoutPayment.length === 1
            ? `"${withoutPayment[0]!.name}" no tiene pago mínimo mensual definido — no entra en el simulador hasta que lo agregues.`
            : `${withoutPayment.length} deudas no tienen pago mínimo mensual definido — no entran en el simulador hasta que lo agregues.`}
        </p>
      )}

      {withPayment.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            {scope === 'family'
              ? 'No tienes deudas de familiares con pago mínimo mensual definido.'
              : 'Necesitas al menos una deuda activa con pago mínimo mensual definido para usar el simulador.'}
          </CardContent>
        </Card>
      ) : (
        <StrategySimulator
          debts={withPayment.map((d) => toSimulator(d, scope))}
          allDebts={(allDebts ?? [])
            .filter((d) => d.monthly_payment != null && d.monthly_payment > 0)
            .map((d) => toSimulator(d, 'all'))}
          scope={scope}
        />
      )}
    </div>
  );
}
