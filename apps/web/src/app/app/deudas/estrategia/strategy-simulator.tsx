'use client';

import { useMemo, useState } from 'react';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import {
  simulateDebtPayoff,
  todayIn,
  type DebtPayoffInput,
  type DebtScope,
} from '@flowfinance/shared/utils';
import { ExportButton } from '@/components/export-button';
import { payoffReport } from '@/lib/debts/payoff-report';
import { mergeOrder } from '@/lib/debts/rules';
import { confirmDebtStrategyAction } from '@/lib/debts/strategy';

interface DebtForSimulator extends DebtPayoffInput {
  name: string;
  currency: string;
}

const FREEDOM: Record<DebtScope, string> = {
  all: 'Libre de deudas en',
  own: 'Libre de tus deudas propias en',
  family: 'Deudas de familiares saldadas en',
};

export function StrategySimulator({
  debts,
  allDebts,
  scope,
}: {
  /** Las que se simulan, ya con la parte que corresponde a la vista. */
  debts: DebtForSimulator[];
  /** Todas las activas: al confirmar una vista, las demás van después en el orden de ataque. */
  allDebts: DebtForSimulator[];
  scope: DebtScope;
}) {
  const [extra, setExtra] = useState('0');
  const extraMonthly = Number(extra) || 0;

  const avalanche = useMemo(() => simulateDebtPayoff(debts, extraMonthly, 'avalanche'), [debts, extraMonthly]);
  const snowball = useMemo(() => simulateDebtPayoff(debts, extraMonthly, 'snowball'), [debts, extraMonthly]);

  const nameById = new Map(debts.map((d) => [d.id, d.name]));
  const fmt = (n: number) => new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' }).format(n);

  const plans = {
    avalanche: { label: 'Avalancha', result: avalanche },
    snowball: { label: 'Bola de nieve', result: snowball },
  };
  const buildReport = (strategy: 'avalanche' | 'snowball') =>
    payoffReport({
      debts,
      plan: plans[strategy],
      other: plans[strategy === 'avalanche' ? 'snowball' : 'avalanche'],
      extraMonthly,
      scope,
      currency: 'USD',
      today: todayIn(null),
    });

  function renderResult(label: string, result: ReturnType<typeof simulateDebtPayoff>, strategy: 'avalanche' | 'snowball') {
    return (
      <Card>
        <CardContent className="space-y-3 py-5">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">{label}</p>
            {result.months_to_freedom !== null && (
              <ExportButton report={() => buildReport(strategy)} />
            )}
          </div>
          {result.months_to_freedom === null ? (
            <p className="text-sm text-ff-red">
              Con este monto extra, el pago mínimo no alcanza a cubrir ni el interés de alguna deuda —
              aumenta el extra mensual.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {FREEDOM[scope]} <span className="font-mono text-ff-green">{result.months_to_freedom} meses</span>
              </p>
              <p className="text-sm text-muted-foreground">
                Interés total pagado: <span className="font-mono text-ff-red">{fmt(result.total_interest_paid)}</span>
              </p>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Orden de ataque:</p>
                <ol className="list-inside list-decimal text-xs text-muted-foreground">
                  {result.order.map((id) => (
                    <li key={id}>{nameById.get(id)}</li>
                  ))}
                </ol>
              </div>
              <form action={confirmDebtStrategyAction}>
                <input type="hidden" name="strategy" value={strategy} />
                <input type="hidden" name="order" value={mergeOrder(result.order, simulateDebtPayoff(allDebts, extraMonthly, strategy).order).join(',')} />
                <Button type="submit" size="sm" className="w-full">
                  Confirmar esta estrategia
                </Button>
                {scope !== 'all' && allDebts.length > debts.length && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Las demás deudas quedan después de estas en el orden de ataque.
                  </p>
                )}
              </form>
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-1.5 py-5">
          <Label htmlFor="extra">¿Cuánto extra puedes destinar cada mes a pagar deuda más rápido?</Label>
          <Input
            id="extra"
            type="number"
            step="0.01"
            min="0"
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="0"
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {renderResult('Avalancha — tasa más alta primero', avalanche, 'avalanche')}
        {renderResult('Bola de nieve — saldo más pequeño primero', snowball, 'snowball')}
      </div>
    </div>
  );
}
