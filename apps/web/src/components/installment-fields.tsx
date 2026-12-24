'use client';

import { useId, useState } from 'react';
import { Input, Label } from '@flowfinance/ui';
import {
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  proposedFirstBillingDate,
} from '@flowfinance/shared/utils';
import { MAX_INSTALLMENT_RATE } from '@flowfinance/shared/schemas';
import { buildInstallmentPreview } from '@/lib/installments/preview';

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
 * «Pagar en cuotas» para una compra con tarjeta de crédito, sin intereses o con intereses. Va DENTRO del formulario
 * de la pantalla: si la casilla está marcada manda `installments_count`, `first_billing_date` e
 * `installments_kind` (`interest_free` o `interest`; con intereses también `interest_rate_annual`, la tasa anual
 * en %); si no, no manda nada y la compra es un cargo normal.
 *
 * El primer corte se propone según el día de corte de la tarjeta y la fecha de la compra, y se puede cambiar
 * (algunos bancos facturan la primera cuota en el ciclo siguiente). El monto de cada cuota no se escribe: sale del
 * total (la última absorbe el redondeo) o, con intereses, de la tasa. Con intereses el monto de la compra es el
 * capital financiado: el interés de cada cuota se suma a la deuda de la tarjeta cuando el banco la factura.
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
  const [withInterest, setWithInterest] = useState(false);
  const [rate, setRate] = useState('');

  const proposed =
    cutDay && ISO_DATE.test(purchaseDate) ? proposedFirstBillingDate(purchaseDate, cutDay) : '';
  const firstDate = typedDate ?? proposed;

  const total = Number(amount);
  const n = Number(count);
  const rateNumber = rate.trim() === '' ? Number.NaN : Number(rate);
  // Con intereses la tasa tiene que ser mayor a 0; sin ella no hay vista previa (no se asume una tasa).
  const preview = buildInstallmentPreview({
    total,
    count: n,
    firstDate,
    rate: withInterest ? (rateNumber > 0 ? rateNumber : Number.NaN) : 0,
  });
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
          Pagar en cuotas
          <span className="block text-xs text-muted-foreground">
            El banco reserva el total en tu cupo, pero solo cobra cada cuota en su corte.
          </span>
        </span>
      </label>

      {enabled && (
        <div className="space-y-3">
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Intereses</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="installments_kind"
                  value="interest_free"
                  checked={!withInterest}
                  onChange={() => setWithInterest(false)}
                  className="h-4 w-4 border-border"
                />
                Sin intereses
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="installments_kind"
                  value="interest"
                  checked={withInterest}
                  onChange={() => setWithInterest(true)}
                  className="h-4 w-4 border-border"
                />
                Con intereses
              </label>
            </div>
          </fieldset>

          {withInterest && (
            <div className="space-y-1.5">
              <Label htmlFor={`${uid}-rate`}>Tasa de interés anual (%)</Label>
              <Input
                id={`${uid}-rate`}
                name="interest_rate_annual"
                type="number"
                inputMode="decimal"
                min="0.01"
                max={MAX_INSTALLMENT_RATE}
                step="any"
                required
                placeholder="Ej. 24"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                El monto de la compra es el capital que financias. Cada cuota incluye capital e
                interés, y el interés se suma a lo que debes en tu tarjeta cuando el banco factura
                esa cuota.
              </p>
            </div>
          )}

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
            <div className="space-y-1.5 rounded-md bg-muted px-3 py-2 text-sm">
              <p>
                {n} cuotas de <span className="font-mono">{money(preview.installment_amount)}</span>
                {preview.last_amount !== preview.installment_amount && (
                  <>
                    {' '}
                    (la última, <span className="font-mono">{money(preview.last_amount)}</span>)
                  </>
                )}
                {preview.kind === 'free' ? ' sin intereses' : ` al ${rateNumber} % anual`}. Hoy el
                banco aparta <span className="font-mono">{money(total)}</span> de tu cupo; cobra la
                primera el {formatDate(firstDate)} y la última el {formatDate(preview.last_date)}.
              </p>
              {preview.kind === 'interest' && (
                <>
                  <p>
                    Pagarás <span className="font-mono">{money(preview.total_interest)}</span> de
                    intereses: <span className="font-mono">{money(preview.total_payable)}</span> en
                    total (tasa efectiva anual {preview.effective_rate} %). La primera cuota son{' '}
                    <span className="font-mono">{money(preview.first_capital)}</span> de capital y{' '}
                    <span className="font-mono">{money(preview.first_interest)}</span> de interés.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cálculo con cuota nivelada y la tasa dividida entre 12 sobre el capital que
                    debes, sin comisiones ni seguros. La cuota que cobre tu banco puede variar unos
                    centavos.
                  </p>
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {withInterest
                ? 'Escribe el monto, la tasa anual, el número de cuotas y el primer corte para ver el calendario.'
                : 'Escribe el monto, el número de cuotas y el primer corte para ver el calendario.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
