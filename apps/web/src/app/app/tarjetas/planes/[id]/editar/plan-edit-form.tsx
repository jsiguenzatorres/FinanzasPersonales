'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Label } from '@flowfinance/ui';
import { MAX_INSTALLMENT_RATE } from '@flowfinance/shared/schemas';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '@flowfinance/shared/utils';
import { SubmitButton } from '@/components/submit-button';
import { updateInstallmentPlanAction } from '@/lib/installments/actions';
import { previewInstallmentEdit } from '@/lib/installments/edit';

const PRESETS = [3, 6, 12, 24];

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Formulario de «Editar cuotas» de un plan activo: número de cuotas y primer corte (y la tasa anual, si el plan lleva
 * intereses). El total de la compra (el capital, con intereses) no cambia, así que el monto de cada cuota se
 * recalcula; la vista previa muestra también qué pasa con lo ya facturado.
 */
export function PlanEditForm({
  planId,
  currency,
  totalAmount,
  installmentsCount,
  installmentAmount,
  interestRate = 0,
  firstBillingDate,
  purchaseDate,
  today,
}: {
  planId: string;
  currency: string;
  totalAmount: number;
  installmentsCount: number;
  installmentAmount: number;
  /** Tasa anual del plan en %; 0 si no lleva intereses. */
  interestRate?: number;
  firstBillingDate: string;
  /** Fecha de la compra; null si ya no se conoce. */
  purchaseDate: string | null;
  today: string;
}) {
  const uid = useId();
  const [count, setCount] = useState(String(installmentsCount));
  const [firstDate, setFirstDate] = useState(firstBillingDate);
  const withInterest = interestRate > 0;
  const [rate, setRate] = useState(String(interestRate));

  const money = (value: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(value);

  const n = Number(count);
  const preview = previewInstallmentEdit(
    {
      total_amount: totalAmount,
      installments_count: installmentsCount,
      installment_amount: installmentAmount,
      first_billing_date: firstBillingDate,
      interest_rate_annual: interestRate,
      status: 'active',
    },
    { count: n, firstDate, ...(withInterest ? { rate: Number(rate) } : {}) },
    today,
  );

  return (
    <form action={updateInstallmentPlanAction} className="space-y-4">
      <input type="hidden" name="plan_id" value={planId} />

      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-count`}>Número de cuotas</Label>
        <Input
          id={`${uid}-count`}
          name="installments_count"
          type="number"
          inputMode="numeric"
          min={MIN_INSTALLMENTS}
          max={MAX_INSTALLMENTS}
          step="1"
          required
          value={count}
          onChange={(e) => setCount(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setCount(String(preset))}
              className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                n === preset
                  ? 'border-landing-terracotta bg-landing-terracotta/10'
                  : 'border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {preset} cuotas
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-first`}>Primer corte en que se factura</Label>
        <Input
          id={`${uid}-first`}
          name="first_billing_date"
          type="date"
          required
          min={purchaseDate ?? undefined}
          value={firstDate}
          onChange={(e) => setFirstDate(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Fecha del corte en que el banco incluye la primera cuota.
        </p>
      </div>

      {withInterest && (
        <div className="space-y-1.5">
          <Label htmlFor={`${uid}-rate`}>Tasa de interés anual (%)</Label>
          <Input
            id={`${uid}-rate`}
            name="interest_rate_annual"
            type="number"
            inputMode="decimal"
            min={0.01}
            max={MAX_INSTALLMENT_RATE}
            step="any"
            required
            value={rate}
            onChange={(e) => setRate(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Tasa nominal anual que cobra el banco sobre el saldo (la que dice tu contrato).
          </p>
        </div>
      )}

      {preview ? (
        <div className="space-y-1 rounded-md bg-muted px-3 py-2 text-sm">
          <p>
            {n} cuotas de <span className="font-mono">{money(preview.installment_amount)}</span>
            {preview.last_amount !== preview.installment_amount && (
              <>
                {' '}
                (la última, <span className="font-mono">{money(preview.last_amount)}</span>)
              </>
            )}{' '}
            {preview.interest ? `al ${preview.interest.rate} % anual` : 'sin intereses'}, de{' '}
            {formatDate(firstDate)} a {formatDate(preview.last_date)}.
          </p>
          {preview.interest && (
            <p className="text-xs text-muted-foreground">
              Intereses en total:{' '}
              <span className="font-mono">{money(preview.interest.total_interest)}</span>; total a
              pagar <span className="font-mono">{money(preview.interest.total_payable)}</span> (tasa
              efectiva {preview.interest.effective_rate.toFixed(2)} % anual). La primera cuota:{' '}
              <span className="font-mono">{money(preview.interest.first_capital)}</span> de capital
              y <span className="font-mono">{money(preview.interest.first_interest)}</span> de
              interés. El banco puede variar unos centavos.
            </p>
          )}
          {preview.changed && (
            <p className="text-xs text-muted-foreground">
              Con estos datos, a hoy estarían facturadas {preview.after.billed} de {n} cuotas
              (ahora: {preview.before.billed} de {installmentsCount}). Lo que falta por facturar
              pasaría de <span className="font-mono">{money(preview.before.pending_amount)}</span> a{' '}
              <span className="font-mono">{money(preview.after.pending_amount)}</span>, y eso cambia
              lo que debes pagar ahora en la tarjeta
              {preview.interest && preview.after.billed > 0
                ? ', y se registrarán los intereses de las cuotas ya facturadas'
                : ''}
              .
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {withInterest
            ? 'Escribe el número de cuotas, el primer corte y la tasa para ver el calendario.'
            : 'Escribe el número de cuotas y el primer corte para ver el calendario.'}
        </p>
      )}

      <div className="flex gap-2">
        <SubmitButton className="flex-1" disabled={!preview}>
          Guardar cuotas
        </SubmitButton>
        <Button asChild variant="outline">
          <Link href="/app/tarjetas">Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
