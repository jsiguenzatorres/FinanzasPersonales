'use client';

import { useState } from 'react';
import { Input, Label, cn } from '@flowfinance/ui';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { ContactSelect } from '@/components/contact-select';
import { SubmitButton } from '@/components/submit-button';
import { createManualLiabilityAction, updateManualLiabilityAction } from '@/lib/net-worth/actions';

const OWNERS = [
  { value: 'own', label: 'Para mí' },
  { value: 'family', label: 'Familiar o amigo' },
] as const;

export interface LiabilityValues {
  id: string;
  name: string;
  liability_type_id: string | null;
  amount: number;
  currency: string;
  person_name: string | null;
  contact_id: string | null;
  family_amount: number | null;
}

/** Alta y edición de un pasivo manual. Con `initial` edita ese pasivo; sin él agrega uno nuevo. */
export function LiabilityForm({
  types,
  currencies,
  contacts,
  relationships,
  initial,
}: {
  types: CatalogOption[];
  currencies: string[];
  /** Deudores del directorio: la persona para quien se adquirió le debe esa parte al usuario. */
  contacts: ContactOption[];
  relationships: CatalogOption[];
  initial?: LiabilityValues;
}) {
  const [owner, setOwner] = useState<'own' | 'family'>(initial?.person_name ? 'family' : 'own');
  const [contact, setContact] = useState<ContactOption | null>(
    contacts.find((c) => c.id === initial?.contact_id) ?? null,
  );

  return (
    <form
      action={initial ? updateManualLiabilityAction : createManualLiabilityAction}
      className="space-y-4"
    >
      {initial && <input type="hidden" name="liability_id" value={initial.id} />}
      <div className="space-y-1.5">
        <Label htmlFor="name">Nombre</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={100}
          defaultValue={initial?.name}
          placeholder="Saldo con proveedor"
        />
      </div>
      <CatalogSelect
        kind="liability_type"
        name="liability_type_id"
        label="Tipo"
        options={types}
        defaultValue={initial?.liability_type_id}
        required
      />
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="amount">Monto</Label>
          <Input
            id="amount"
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            defaultValue={initial?.amount}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="currency">Moneda</Label>
          <select
            id="currency"
            name="currency"
            required
            defaultValue={initial?.currency ?? 'USD'}
            className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">¿Para quién es?</legend>
        <div className="flex rounded-xl border border-border bg-muted/60 p-1">
          {OWNERS.map((option) => (
            <label
              key={option.value}
              className={cn(
                'flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring',
                owner === option.value
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <input
                type="radio"
                name="owner"
                value={option.value}
                checked={owner === option.value}
                onChange={() => setOwner(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      {owner === 'family' && (
        <div className="space-y-4">
          <ContactSelect
            role="debtor"
            contacts={contacts}
            relationships={relationships}
            defaultValue={contact?.id ?? ''}
            onChange={setContact}
          />
          <div className="space-y-1.5">
            <Label htmlFor="person_name">Nombre del familiar o amigo</Label>
            <Input
              key={contact?.id ?? 'manual-name'}
              id="person_name"
              name="person_name"
              required
              maxLength={100}
              readOnly={!!contact}
              defaultValue={contact?.name ?? initial?.person_name ?? ''}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="family_amount">¿Cuánto es de esa persona? (opcional)</Label>
            <Input
              id="family_amount"
              name="family_amount"
              type="number"
              step="0.01"
              min="0.01"
              defaultValue={initial?.family_amount ?? undefined}
              placeholder="Todo el monto"
            />
            <p className="text-xs text-muted-foreground">
              Déjalo vacío si es todo. Si te va pagando, baja esta parte: aquí no se registran
              abonos.
            </p>
          </div>
        </div>
      )}

      <SubmitButton className="w-full">{initial ? 'Guardar cambios' : 'Agregar'}</SubmitButton>
    </form>
  );
}
