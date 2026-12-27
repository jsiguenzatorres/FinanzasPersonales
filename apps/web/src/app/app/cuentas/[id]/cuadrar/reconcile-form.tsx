'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Input, Label } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { reconcileAccountAction } from '@/lib/accounts/reconcile-actions';
import { balanceDifference, parseBalance } from '@/lib/accounts/reconcile';

export function ReconcileForm({
  adjustmentId,
  account,
  categories,
}: {
  adjustmentId: string;
  account: { id: string; currency: string; balance: number };
  categories: { id: string; name: string; group: string }[];
}) {
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState<'adjust' | 'expense'>('adjust');
  const real = parseBalance(typed);
  const difference = real === null ? null : balanceDifference(real, account.balance);
  const missing = difference !== null && difference < 0;
  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: account.currency }).format(n);
  const groups = Object.entries(
    categories.reduce<Record<string, typeof categories>>((all, c) => {
      (all[c.group] ??= []).push(c);
      return all;
    }, {}),
  );

  return (
    <form action={reconcileAccountAction} className="space-y-4">
      <input type="hidden" name="account_id" value={account.id} />
      <input type="hidden" name="adjustment_id" value={adjustmentId} />
      <input type="hidden" name="seen_balance" value={account.balance} />

      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted-foreground">Saldo en la app</span>
        <span className="font-mono text-lg">{fmt(account.balance)}</span>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="real_balance">Saldo real ({account.currency})</Label>
        <Input
          id="real_balance"
          name="real_balance"
          type="number"
          step="0.01"
          required
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-describedby="diferencia"
        />
        <p className="text-xs text-muted-foreground">
          El que ves en tu banco o, si es efectivo, el que cuentes.
        </p>
      </div>

      <p id="diferencia" role="status" className="text-sm">
        {difference === null ? (
          ''
        ) : difference === 0 ? (
          <span className="text-ff-green">Ya cuadra: no hay nada que ajustar.</span>
        ) : missing ? (
          <>
            Tienes <span className="font-mono text-ff-red">{fmt(-difference)}</span> menos de lo que
            dice la app.
          </>
        ) : (
          <>
            Tienes <span className="font-mono text-ff-green">{fmt(difference)}</span> más de lo que
            dice la app.
          </>
        )}
      </p>

      {missing && (
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">¿Qué pasó?</legend>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="reason"
              value="adjust"
              checked={reason === 'adjust'}
              onChange={() => setReason('adjust')}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            No sé, o no fue un gasto: solo ajustar el saldo
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="reason"
              value="expense"
              checked={reason === 'expense'}
              onChange={() => setReason('expense')}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            Fue un gasto que olvidé anotar: contarlo en mis gastos de hoy
          </label>
        </fieldset>
      )}

      {missing && reason === 'expense' && (
        <div className="space-y-1.5">
          <Label htmlFor="category_id">Categoría (opcional)</Label>
          <select
            id="category_id"
            name="category_id"
            className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Sin categoría</option>
            {groups.map(([group, items]) => (
              <optgroup key={group} label={group}>
                {items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}

      {difference !== null && difference > 0 && (
        <p className="text-xs text-muted-foreground">
          El ajuste no cuenta como ingreso. Si es un pago que recibiste, mejor{' '}
          <Link href="/app/ingresos/nueva" className="underline">
            regístralo en Ingresos
          </Link>
          .
        </p>
      )}

      {difference !== null && difference !== 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="note">Nota (opcional)</Label>
          <Input
            id="note"
            name="note"
            maxLength={200}
            autoComplete="off"
            placeholder="Comisión del banco, retiro…"
          />
        </div>
      )}

      <SubmitButton className="w-full" disabled={difference === null || difference === 0}>
        Cuadrar saldo
      </SubmitButton>
    </form>
  );
}
