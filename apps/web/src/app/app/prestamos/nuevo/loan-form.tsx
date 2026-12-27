'use client';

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
import { HandCoins } from 'lucide-react';
import type { CatalogOption, ContactOption, DebtOption } from '@flowfinance/shared/schemas';
import { createFamilyLoanAction } from '@/lib/loans/actions';
import { CatalogSelect } from '@/components/catalog-select';
import { ContactSelect } from '@/components/contact-select';
import { NoEmailNotice, SaveContactFields } from '@/components/save-contact-fields';
import { DebtSelect } from '@/components/debt-select';
import { InstallmentFields } from '@/components/installment-fields';
import { SubmitButton } from '@/components/submit-button';
import { todayIn } from '@flowfinance/shared/utils';

interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

interface CardOption {
  id: string;
  label: string;
  currency: string;
  /** Día de corte de la tarjeta de crédito: propone el primer corte de las cuotas. */
  cutDay: number | null;
}

interface CurrencyOption {
  code: string;
}

export interface ExistingTransaction {
  id: string;
  amount: number;
  currency: string;
  merchant_name: string | null;
  description: string | null;
  transaction_date: string;
}

export function LoanForm({
  contacts,
  relationships,
  deliveryModes,
  categories,
  debts,
  accounts,
  cards,
  currencies,
  existingTransaction,
}: {
  /** Deudores guardados en el directorio de contactos (Configuración → Contactos). */
  contacts: ContactOption[];
  /** Parentescos del usuario, para agregar un contacto sin salir del formulario. */
  relationships: CatalogOption[];
  /** Modalidades de entrega del usuario (catálogo editable); cada una se apoya en un valor interno (`behavior`). */
  deliveryModes: CatalogOption[];
  /** Categorías de destino del usuario (catálogo editable). */
  categories: CatalogOption[];
  /** Créditos propios activos con los que se puede haber financiado el préstamo. */
  debts: DebtOption[];
  accounts: AccountOption[];
  cards: CardOption[];
  currencies: CurrencyOption[];
  existingTransaction?: ExistingTransaction;
}) {
  // Valor interno de la modalidad elegida: de él depende si pide tarjeta o cuenta y el aviso del retiro con tarjeta.
  const [deliveryMethod, setDeliveryMethod] = useState(deliveryModes[0]?.behavior ?? 'cash');
  // Deudor elegido del directorio: sus datos se muestran y el servidor los lee del contacto; sin él se escriben a mano.
  const [contact, setContact] = useState<ContactOption | null>(null);
  // Lo escrito a mano: para ofrecer guardar a esa persona o usar un contacto parecido.
  const [personName, setPersonName] = useState('');
  const [personEmail, setPersonEmail] = useState('');
  const [confirmedCashAdvance, setConfirmedCashAdvance] = useState(false);
  const [linkedAmount, setLinkedAmount] = useState(existingTransaction ? String(existingTransaction.amount) : '');
  // Monto, moneda, fecha y tarjeta se siguen aquí para ofrecer y calcular las cuotas sin intereses.
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [deliveryDate, setDeliveryDate] = useState(() => todayIn(null));
  const [cardId, setCardId] = useState(cards[0]?.id ?? '');
  const selectedCard = cards.find((c) => c.id === cardId);
  const isRetroactive = !!existingTransaction;

  const isCardDelivery = deliveryMethod === 'credit_purchase' || deliveryMethod === 'credit_cash_advance';
  const isCashAdvance = deliveryMethod === 'credit_cash_advance';

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-yellow/10">
          <HandCoins className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
        </div>
        <CardTitle>{isRetroactive ? 'Vincular gasto a préstamo' : 'Nuevo préstamo familiar'}</CardTitle>
        <CardDescription>
          {isRetroactive
            ? 'Marca este gasto (o una parte) como dinero prestado, no gastado'
            : 'Sin interés — control de dinero prestado a familia o amigos'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">

        <form action={createFamilyLoanAction} className="space-y-4">
          <ContactSelect
            role="debtor"
            contacts={contacts}
            relationships={relationships}
            value={contact?.id ?? ''}
            onChange={setContact}
          />

          <div className="space-y-1.5">
            <Label htmlFor="person_name">Nombre del deudor</Label>
            <Input
              key={contact?.id ?? 'manual-name'}
              id="person_name"
              name="person_name"
              required
              readOnly={!!contact}
              defaultValue={contact?.name ?? personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Nombre de la persona"
            />
          </div>

          {contact ? (
            <div className="space-y-1.5">
              <Label htmlFor="relationship">Parentesco</Label>
              <Input
                key={contact.id}
                id="relationship"
                readOnly
                defaultValue={contact.relationship ?? ''}
              />
            </div>
          ) : (
            <CatalogSelect
              kind="relationship"
              name="contact_relationship_id"
              label="Parentesco (opcional)"
              options={relationships}
              emptyLabel="Sin indicar"
            />
          )}

          <div className="space-y-1.5">
            <Label htmlFor="person_email">Correo del deudor (opcional)</Label>
            <Input
              key={contact?.id ?? 'manual-email'}
              id="person_email"
              name="person_email"
              type="email"
              readOnly={!!contact}
              defaultValue={contact?.email ?? personEmail}
              onChange={(e) => setPersonEmail(e.target.value)}
              placeholder="correo@ejemplo.com"
            />
            {contact && (
              <p className="text-xs text-muted-foreground">
                Datos del contacto. Para cambiarlos, edítalo en Configuración → Contactos.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Si lo agregas, le llegan recordatorios automáticos por correo antes y después de la
              fecha de pago, y su estado de cuenta cada mes — no tienes que escribirle tú.
            </p>
            <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
              <input
                type="checkbox"
                name="reminders_enabled"
                defaultChecked
                className="h-4 w-4 rounded border-border"
              />
              Enviarle recordatorios de pago y su estado de cuenta mensual
            </label>
            <NoEmailNotice contact={contact} name={personName} email={personEmail} />
          </div>

          {!contact && (
            <SaveContactFields
              role="debtor"
              contacts={contacts}
              name={personName}
              email={personEmail}
              onUse={setContact}
            />
          )}

          {isRetroactive ? (
            <>
              <input type="hidden" name="existing_transaction_id" value={existingTransaction.id} />
              <input type="hidden" name="currency" value={existingTransaction.currency} />
              <input type="hidden" name="delivery_date" value={existingTransaction.transaction_date} />
              <input type="hidden" name="delivery_method" value="transfer" />
              <input type="hidden" name="original_amount" value={linkedAmount} />

              <div className="rounded-md border border-border bg-card px-4 py-3 text-sm">
                <p className="font-medium">
                  {existingTransaction.merchant_name || existingTransaction.description || 'Gasto'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {existingTransaction.transaction_date} · monto total{' '}
                  {new Intl.NumberFormat('es-SV', {
                    style: 'currency',
                    currency: existingTransaction.currency,
                  }).format(existingTransaction.amount)}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="linked_amount">¿Cuánto de este gasto es el préstamo?</Label>
                <Input
                  id="linked_amount"
                  name="linked_amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={existingTransaction.amount}
                  required
                  value={linkedAmount}
                  onChange={(e) => setLinkedAmount(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Deja el monto completo si todo el gasto fue para tu familiar, o ajústalo si solo una
                  parte lo es.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="original_amount">Monto</Label>
                  <Input
                    id="original_amount"
                    name="original_amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="currency">Moneda</Label>
                  <select
                    id="currency"
                    name="currency"
                    required
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {currencies.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="delivery_date">Fecha de entrega</Label>
                <Input
                  id="delivery_date"
                  name="delivery_date"
                  type="date"
                  required
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                />
              </div>

              <CatalogSelect
                kind="loan_delivery_mode"
                name="delivery_mode_id"
                label="Modalidad de entrega"
                options={deliveryModes}
                required
                onChange={(option) => {
                  setDeliveryMethod(option?.behavior ?? 'cash');
                  setConfirmedCashAdvance(false);
                }}
              />

              {isCashAdvance && (
                <div className="space-y-2 rounded-md border border-ff-red/30 bg-ff-red/10 px-4 py-3">
                  <p className="text-sm text-ff-red">
                    🤖 <strong>MiCartera:</strong> Alerta máxima. Un retiro de efectivo con tarjeta NO tiene
                    período de gracia — los intereses corren desde hoy mismo, más la comisión de retiro
                    (3-5% + $2-5). Es la forma más cara de prestar dinero. Si puedes, usa transferencia o
                    efectivo de tu cuenta de ahorro en su lugar.
                  </p>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={confirmedCashAdvance}
                      onChange={(e) => setConfirmedCashAdvance(e.target.checked)}
                      className="h-4 w-4 rounded border-border"
                    />
                    Entiendo el costo y quiero continuar de todas formas
                  </label>
                </div>
              )}

              {isCardDelivery ? (
                <div className="space-y-1.5">
                  <Label htmlFor="origin_card_id">Tarjeta usada</Label>
                  <select
                    id="origin_card_id"
                    name="origin_card_id"
                    required
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.currency})
                      </option>
                    ))}
                  </select>
                  {cards.length === 0 && (
                    <p className="text-xs text-ff-red">No tienes tarjetas activas registradas.</p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="origin_account_id">Cuenta de origen</Label>
                  <select
                    id="origin_account_id"
                    name="origin_account_id"
                    required
                    className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                  {accounts.length === 0 && (
                    <p className="text-xs text-ff-red">No tienes cuentas activas registradas.</p>
                  )}
                </div>
              )}
            </>
          )}

          {!isRetroactive && deliveryMethod === 'credit_purchase' && cards.length > 0 && (
            <InstallmentFields
              amount={amount}
              currency={currency}
              purchaseDate={deliveryDate}
              cutDay={selectedCard?.cutDay ?? null}
            />
          )}

          <CatalogSelect
            kind="loan_category"
            name="category_id"
            label="Categoría de destino (opcional)"
            options={categories}
            emptyLabel="Sin categoría"
          />

          <DebtSelect
            name="funded_by_debt_id"
            label="¿Con qué crédito lo financiaste? (opcional)"
            debts={debts}
            currencies={currencies}
          />

          <div className="space-y-1.5">
            <Label htmlFor="agreed_payment_date">Fecha de pago acordada (opcional)</Label>
            <Input id="agreed_payment_date" name="agreed_payment_date" type="date" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">Notas (opcional)</Label>
            <Input id="notes" name="notes" placeholder="Notas adicionales" />
          </div>

          <SubmitButton
            className="w-full"
            disabled={
              !isRetroactive &&
              ((isCardDelivery && cards.length === 0) ||
                (!isCardDelivery && accounts.length === 0) ||
                (isCashAdvance && !confirmedCashAdvance))
            }
          >
            {isRetroactive ? 'Vincular préstamo' : 'Registrar préstamo'}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
