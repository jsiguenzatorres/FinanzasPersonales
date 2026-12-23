'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { CreditCard as CreditCardIcon } from 'lucide-react';
import { CARD_TYPE_LABELS, type CardType } from '@flowfinance/shared/schemas';
import { SubmitButton } from '@/components/submit-button';
import { SegmentedToggle } from '@/components/segmented-toggle';
import { createCreditCardAction, editCreditCardAction } from '@/lib/credit-cards/actions';

const SV_BANKS = [
  'BAC Credomatic',
  'Banco Agrícola',
  'Banco Cuscatlán',
  'Davivienda',
  'Banco Promerica',
  'Banco Hipotecario',
  'Banco Azul',
  'Otro',
];

const CARD_BRANDS = ['Visa', 'MasterCard', 'American Express', 'Discover'];

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface DebitAccountOption {
  id: string;
  name: string;
  currency: string;
}

/** Datos de una tarjeta ya registrada, para el formulario de edición. */
export interface CardFormInitial {
  id: string;
  card_type: CardType;
  bank_name: string;
  card_name: string;
  card_brand: string | null;
  card_number_mask: string | null;
  currency: string;
  credit_limit: number | null;
  cut_day: number | null;
  payment_due_day: number | null;
  /** En porcentaje (36), no en decimal. */
  interest_rate_annual_pct: number;
  min_payment_pct: number | null;
  opening_balance: number;
  /** Nombre de la cuenta asociada (solo débito). */
  debit_account_name: string | null;
}

export function CardForm({
  currencies,
  debitAccounts,
  initial,
}: {
  /** Monedas disponibles (solo se usan al crear una tarjeta de crédito). */
  currencies: string[];
  /** Cuentas que se pueden asociar a una tarjeta de débito (solo al crear). */
  debitAccounts: DebitAccountOption[];
  initial?: CardFormInitial;
}) {
  const isEditing = !!initial;
  const [cardType, setCardType] = useState<CardType>(initial?.card_type ?? 'credit');
  const isDebit = cardType === 'debit';

  // Si el banco guardado ya no está en la lista, se conserva como opción para no perderlo al editar.
  const banks =
    initial && !SV_BANKS.includes(initial.bank_name) ? [initial.bank_name, ...SV_BANKS] : SV_BANKS;

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-red/10">
            <CreditCardIcon className="h-5 w-5 text-ff-red" aria-hidden="true" />
          </div>
          <CardTitle>{isEditing ? 'Editar tarjeta' : 'Nueva tarjeta'}</CardTitle>
          <CardDescription>
            {isEditing
              ? isDebit
                ? 'El tipo, la moneda y la cuenta asociada no se cambian: los movimientos ya registrados dependen de ellos.'
                : `El tipo y la moneda (${initial.currency}) no se cambian. El saldo actual se calcula solo con tus cargos y pagos.`
              : isDebit
                ? 'Registra tu tarjeta de débito y asóciala a la cuenta de la que sale el dinero.'
                : 'Registra tu tarjeta para trackear cargos y evitar intereses.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            action={isEditing ? editCreditCardAction : createCreditCardAction}
            className="space-y-4"
          >
            {isEditing && <input type="hidden" name="card_id" value={initial.id} />}
            <input type="hidden" name="card_type" value={cardType} />

            {isEditing ? (
              <p className="text-sm">
                Tipo:{' '}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                  {CARD_TYPE_LABELS[cardType]}
                </span>
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label>Tipo de tarjeta</Label>
                <SegmentedToggle
                  value={cardType}
                  onChange={setCardType}
                  options={[
                    { value: 'credit', label: 'Crédito' },
                    { value: 'debit', label: 'Débito' },
                  ]}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="bank_name">Banco</Label>
              <select
                id="bank_name"
                name="bank_name"
                required
                defaultValue={initial?.bank_name}
                className={SELECT_CLASS}
              >
                {banks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="card_name">Nombre de la tarjeta</Label>
              <Input
                id="card_name"
                name="card_name"
                required
                defaultValue={initial?.card_name}
                placeholder={isDebit ? 'Débito Nómina' : 'Visa Platinum'}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="card_brand">Marca</Label>
                <select
                  id="card_brand"
                  name="card_brand"
                  defaultValue={initial?.card_brand ?? ''}
                  className={SELECT_CLASS}
                >
                  {CARD_BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="card_number_mask">Últimos 4 dígitos</Label>
                <Input
                  id="card_number_mask"
                  name="card_number_mask"
                  maxLength={4}
                  defaultValue={initial?.card_number_mask ?? ''}
                  placeholder="1234"
                />
              </div>
            </div>

            {isDebit ? (
              <DebitFields
                isEditing={isEditing}
                accounts={debitAccounts}
                accountName={initial?.debit_account_name}
              />
            ) : (
              <CreditFields isEditing={isEditing} currencies={currencies} initial={initial} />
            )}

            <SubmitButton
              className="w-full"
              disabled={isDebit && !isEditing && debitAccounts.length === 0}
            >
              {isEditing ? 'Guardar cambios' : 'Crear tarjeta'}
            </SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function DebitFields({
  isEditing,
  accounts,
  accountName,
}: {
  isEditing: boolean;
  accounts: DebitAccountOption[];
  accountName?: string | null;
}) {
  if (isEditing) {
    return (
      <div className="space-y-1.5">
        <Label>Cuenta asociada</Label>
        <p className="rounded-md border border-border bg-card px-3 py-2 text-sm">
          {accountName ?? '—'}
        </p>
        <p className="text-xs text-muted-foreground">
          El saldo es el de esa cuenta. Para usar otra, crea una tarjeta nueva y archiva esta.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor="debit_account_id">Cuenta asociada</Label>
      {accounts.length === 0 ? (
        <p className="text-xs text-ff-red">
          Necesitas una cuenta bancaria para asociar la tarjeta.{' '}
          <Link href="/app/cuentas/nueva" className="underline">
            Crear una cuenta
          </Link>
        </p>
      ) : (
        <>
          <select id="debit_account_id" name="debit_account_id" required className={SELECT_CLASS}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Sin límite, corte ni saldo propio: cada compra sale de esta cuenta y su saldo se ve aquí
            sin pedirlo.
          </p>
        </>
      )}
    </div>
  );
}

function CreditFields({
  isEditing,
  currencies,
  initial,
}: {
  isEditing: boolean;
  currencies: string[];
  initial?: CardFormInitial;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        {!isEditing && (
          <div className="space-y-1.5">
            <Label htmlFor="currency">Moneda</Label>
            <select
              id="currency"
              name="currency"
              required
              defaultValue="USD"
              className={SELECT_CLASS}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={`space-y-1.5 ${isEditing ? 'col-span-2' : ''}`}>
          <Label htmlFor="credit_limit">Límite de crédito</Label>
          <Input
            id="credit_limit"
            name="credit_limit"
            type="number"
            step="0.01"
            min="0.01"
            required
            defaultValue={initial?.credit_limit ?? undefined}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="opening_balance">Deuda que ya tiene la tarjeta (opcional)</Label>
        <Input
          id="opening_balance"
          name="opening_balance"
          type="number"
          step="0.01"
          min="0"
          defaultValue={initial?.opening_balance ?? 0}
        />
        <p className="text-xs text-muted-foreground">
          Solo lo que ya debías antes de usar la app. El saldo actual se calcula solo: esta deuda
          más tus cargos, menos tus pagos.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="cut_day">Día de corte</Label>
          <Input
            id="cut_day"
            name="cut_day"
            type="number"
            min="1"
            max="31"
            required
            defaultValue={initial?.cut_day ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="payment_due_day">Día de pago</Label>
          <Input
            id="payment_due_day"
            name="payment_due_day"
            type="number"
            min="1"
            max="31"
            required
            defaultValue={initial?.payment_due_day ?? undefined}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="interest_rate_annual_pct">Tasa anual (%)</Label>
          <Input
            id="interest_rate_annual_pct"
            name="interest_rate_annual_pct"
            type="number"
            step="0.01"
            min="0"
            placeholder="36"
            required
            defaultValue={initial?.interest_rate_annual_pct}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="min_payment_pct">Pago mínimo (%)</Label>
          <Input
            id="min_payment_pct"
            name="min_payment_pct"
            type="number"
            step="0.01"
            min="0"
            max="100"
            defaultValue={initial?.min_payment_pct ?? 5}
          />
        </div>
      </div>
    </>
  );
}
