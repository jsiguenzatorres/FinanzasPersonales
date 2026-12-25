'use client';

import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Button, Input, Label } from '@flowfinance/ui';
import { Plus } from 'lucide-react';
import type { DebtOption } from '@flowfinance/shared/schemas';
import { createDebtQuickAction } from '@/lib/debts/actions';
import { debtOptionLabel } from '@/lib/debts/rules';
import { todayIn } from '@flowfinance/shared/utils';

const FIELD_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Selector del crédito con el que se financió un préstamo («¿Con qué crédito lo financiaste?») con «Registrar un
 * crédito nuevo» dentro del propio formulario: el usuario crea la deuda sin salir de la pantalla y sin perder lo que
 * llevaba escrito, y queda elegida. Va DENTRO del <form> de la pantalla, así que el alta rápida no usa otro <form> ni
 * campos con `name`, y Enter registra el crédito en vez de enviar el formulario.
 *
 * El valor que se envía es el id de la deuda (`name`); vacío significa «con mi propio dinero».
 */
export function DebtSelect({
  name,
  label,
  debts,
  currencies,
  defaultValue,
}: {
  name: string;
  label: string;
  debts: DebtOption[];
  currencies: { code: string }[];
  defaultValue?: string | null;
}) {
  const uid = useId();
  const [items, setItems] = useState<DebtOption[]>(debts);
  const [value, setValue] = useState(defaultValue ?? '');

  const [open, setOpen] = useState(false);
  const [debtName, setDebtName] = useState('');
  const [creditor, setCreditor] = useState('');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(
    currencies.some((c) => c.code === 'USD') ? 'USD' : (currencies[0]?.code ?? 'USD'),
  );
  const [rate, setRate] = useState('0');
  const [startDate, setStartDate] = useState(() => todayIn(null));
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    setError('');
  }

  function save() {
    if (pending) return;
    setError('');
    startTransition(async () => {
      const result = await createDebtQuickAction({
        name: debtName,
        creditor,
        credit_reference: reference || undefined,
        original_amount: Number(amount),
        currency,
        interest_rate_annual: Number(rate),
        start_date: startDate,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setItems((list) =>
        list.some((d) => d.id === result.debt.id) ? list : [...list, result.debt],
      );
      setValue(result.debt.id);
      setDebtName('');
      setCreditor('');
      setReference('');
      setAmount('');
      close();
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (event.key === 'Enter') {
      event.preventDefault(); // no enviar el formulario de la pantalla
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  const canSave = debtName.trim() !== '' && creditor.trim() !== '' && Number(amount) > 0;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${uid}-select`}>{label}</Label>
      <select
        id={`${uid}-select`}
        name={name}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={FIELD_CLASS}
      >
        <option value="">Con mi propio dinero (sin crédito)</option>
        {items.map((d) => (
          <option key={d.id} value={d.id}>
            {debtOptionLabel(d)}
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">
        Si pediste prestado para prestarle a tu familiar, elige ese crédito: queda ligado al
        préstamo. No cambia tu patrimonio neto.{' '}
        {items.length === 0 && (
          <>
            Aún no tienes créditos activos en{' '}
            <Link href="/app/deudas" className="underline">
              Deudas
            </Link>
            .
          </>
        )}
      </p>

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 text-sm text-ff-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Registrar un crédito nuevo
        </button>
      ) : (
        <div
          role="group"
          aria-label="Registrar un crédito nuevo"
          className="space-y-3 rounded-lg border border-border bg-muted/40 p-3"
        >
          <div className="space-y-1">
            <Label htmlFor={`${uid}-name`}>Nombre del crédito</Label>
            <Input
              id={`${uid}-name`}
              value={debtName}
              onChange={(e) => setDebtName(e.target.value)}
              onKeyDown={onKeyDown}
              maxLength={150}
              autoComplete="off"
              autoFocus
              placeholder="Crédito para préstamo familiar"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${uid}-creditor`}>A quién se lo pediste</Label>
              <Input
                id={`${uid}-creditor`}
                value={creditor}
                onChange={(e) => setCreditor(e.target.value)}
                onKeyDown={onKeyDown}
                maxLength={150}
                autoComplete="off"
                placeholder="Cooperativa Ejemplo"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-reference`}>Referencia (opcional)</Label>
              <Input
                id={`${uid}-reference`}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                onKeyDown={onKeyDown}
                maxLength={60}
                autoComplete="off"
                placeholder="N.º de crédito"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${uid}-amount`}>Monto</Label>
              <Input
                id={`${uid}-amount`}
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={onKeyDown}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-currency`}>Moneda</Label>
              <select
                id={`${uid}-currency`}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                onKeyDown={onKeyDown}
                className={FIELD_CLASS}
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-rate`}>Tasa anual %</Label>
              <Input
                id={`${uid}-rate`}
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                onKeyDown={onKeyDown}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${uid}-start`}>Fecha en que te lo dieron</Label>
            <Input
              id={`${uid}-start`}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Queda en Deudas como préstamo personal con el saldo igual al monto. Completa el plazo y
            la cuota después, al editarla.
          </p>

          {error && (
            <p role="alert" className="text-sm text-ff-red">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={save} disabled={pending || !canSave}>
              {pending ? 'Guardando…' : 'Guardar crédito'}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={close} disabled={pending}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
