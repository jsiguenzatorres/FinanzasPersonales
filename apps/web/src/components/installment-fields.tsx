'use client';

import { useId, useState } from 'react';
import { Input, Label } from '@flowfinance/ui';
import {
  billingDate,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  proposedFirstBillingDate,
  splitInstallments,
} from '@flowfinance/shared/utils';

const PRESETS = [3, 6, 12, 24];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * «Pagar en cuotas sin intereses» para una compra con tarjeta de crédito. Va DENTRO del formulario de la pantalla:
 * si la casilla está marcada manda `installments_count` y `first_billing_date` (y `installments_enabled`); si no, no
 * manda nada y la compra es un cargo normal.
 *
 * El primer corte se propone según el día de corte de la tarjeta y la fecha de la compra, y se puede cambiar
 * (algunos bancos facturan la primera cuota en el ciclo siguiente). El monto de cada cuota no se escribe: sale del
 * total y la última absorbe el redondeo.
 */
export function InstallmentFields({
  amount,
  currency,
  purchaseDate,
  cutDay,
}: {
  /** Total de la compra, tal como está escrito en el formulario. */
  amount: string;
  currency: string;
  purchaseDate: string;
  /** Día de corte de la tarjeta elegida; null si no se conoce. */
  cutDay: number | null;
}) {
  const uid = useId();
  const [enabled, setEnabled] = useState(false);
  const [count, setCount] = useState('3');
  const [typedDate, setTypedDate] = useState<string | null>(null);

  const proposed =
    cutDay && ISO_DATE.test(purchaseDate) ? proposedFirstBillingDate(purchaseDate, cutDay) : '';
  const firstDate = typedDate ?? proposed;

  const total = Number(amount);
  const n = Number(count);
  const validCount = Number.isInteger(n) && n >= MIN_INSTALLMENTS && n <= MAX_INSTALLMENTS;
  const preview =
    total > 0 && validCount && ISO_DATE.test(firstDate)
      ? { ...splitInstallments(total, n), last_date: billingDate(firstDate, n - 1) }
      : null;
  const money = (value: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(value);

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-3">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="installments_enabled"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-border"
        />
        <span>
          Pagar en cuotas sin intereses
          <span className="block text-xs text-muted-foreground">
            El banco reserva el total en tu cupo, pero solo cobra cada cuota en su corte.
          </span>
        </span>
      </label>

      {enabled && (
        <div className="space-y-3">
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
              min={purchaseDate || undefined}
              value={firstDate}
              onChange={(e) => setTypedDate(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {cutDay
                ? `Propuesto según el corte de tu tarjeta (día ${cutDay}). Cámbialo si tu banco factura la primera cuota en otro ciclo.`
                : 'Fecha del corte en que el banco incluye la primera cuota.'}
            </p>
          </div>

          {preview ? (
            <p className="rounded-md bg-muted px-3 py-2 text-sm">
              {n} cuotas de <span className="font-mono">{money(preview.installment_amount)}</span>
              {preview.last_amount !== preview.installment_amount && (
                <>
                  {' '}
                  (la última, <span className="font-mono">{money(preview.last_amount)}</span>)
                </>
              )}{' '}
              sin intereses. Hoy el banco aparta <span className="font-mono">{money(total)}</span>{' '}
              de tu cupo; cobra la primera el {formatDate(firstDate)} y la última el{' '}
              {formatDate(preview.last_date)}.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Escribe el monto, el número de cuotas y el primer corte para ver el calendario.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
