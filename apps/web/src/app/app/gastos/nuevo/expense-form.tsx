'use client';

import { useRef, useState, useTransition } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { Receipt } from 'lucide-react';
import { RepeatCheckbox } from '@/components/repeat-link';
import { SubmitButton } from '@/components/submit-button';
import { SegmentedToggle } from '@/components/segmented-toggle';
import { SpaceSelect } from '@/components/space-select';
import { InstallmentFields } from '@/components/installment-fields';
import { createExpenseAction, editExpenseAction } from '@/lib/expenses/actions';
import { classifyExpenseCategory } from '@/lib/expenses/classify';
import { scanReceiptAction } from '@/lib/expenses/ocr';
import { AiAssistNote } from '@/components/finn/ai-assist-note';
import { compressImageFile } from '@/lib/attachments/compress-image';
import { CategoryQuickAdd } from '@/components/category-quick-add';
import { mergeGroup } from '@/lib/categories/options';
import { mergeById } from '@/lib/merge-by-id';
import type { CategoryRef, GroupRef } from '@/lib/categories/quick-types';
import type { MySpace } from '@/lib/collab/get-my-spaces';
import { todayIn } from '@flowfinance/shared/utils';

interface CategoryOption {
  id: string;
  name: string;
  groupName: string;
}

interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

interface CardOption {
  id: string;
  label: string;
  currency: string;
  /** Solo la tarjeta de crédito paga en cuotas. */
  cardType: 'credit' | 'debit';
  /** Día de corte (tarjeta de crédito); sirve para proponer el primer corte de las cuotas. */
  cutDay: number | null;
}

/** Cuotas de una compra ya registrada: bloquean el monto, la moneda y la tarjeta. */
export interface ExpenseInstallmentPlan {
  count: number;
  amount: string;
  /** Tasa anual en % si el plan lleva intereses; 0 o sin ella, sin intereses. */
  rate?: number;
}

interface CurrencyOption {
  code: string;
}

export interface ExpenseInitialValues {
  id: string;
  merchant_name: string;
  description: string;
  amount: string;
  currency: string;
  transaction_date: string;
  category_id: string;
  payment_method: 'account' | 'card';
  account_id?: string;
  card_id?: string;
  receipt_url?: string;
  collab_space_id?: string;
}

export function ExpenseForm({
  categories,
  categoryGroups,
  accounts,
  cards,
  currencies,
  spaces,
  initialValues,
  repeat,
  installmentPlan,
}: {
  categories: CategoryOption[];
  /** Grupos que se ofrecen al agregar una categoría desde este formulario. */
  categoryGroups: GroupRef[];
  accounts: AccountOption[];
  cards: CardOption[];
  currencies: CurrencyOption[];
  spaces: MySpace[];
  initialValues?: ExpenseInitialValues;
  /** Llega desde «Movimientos fijos»: «Se repite» ya viene marcado. */
  repeat?: boolean;
  /** La compra que se edita se paga en cuotas sin intereses. */
  installmentPlan?: ExpenseInstallmentPlan;
}) {
  const isEditing = !!initialValues;
  const locked = !!installmentPlan;

  const [merchantName, setMerchantName] = useState(initialValues?.merchant_name ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [amount, setAmount] = useState(initialValues?.amount ?? '');
  const [currency, setCurrency] = useState(initialValues?.currency ?? 'USD');
  const [transactionDate, setTransactionDate] = useState(
    initialValues?.transaction_date ?? todayIn(null),
  );
  const [categoryId, setCategoryId] = useState(initialValues?.category_id ?? '');
  // Categorías y grupos agregados desde este mismo formulario (se suman a los que llegaron del servidor).
  const [addedCategories, setAddedCategories] = useState<CategoryOption[]>([]);
  const [addedGroups, setAddedGroups] = useState<GroupRef[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'account' | 'card'>(
    initialValues?.payment_method ?? 'account',
  );
  const [cardId, setCardId] = useState(initialValues?.card_id ?? cards[0]?.id ?? '');
  const selectedCard = cards.find((c) => c.id === cardId);
  const [suggestion, setSuggestion] = useState<{ name: string; confidence: number; source: 'history' | 'ai' } | null>(null);
  const [suggestionError, setSuggestionError] = useState('');
  const [isClassifying, startClassifying] = useTransition();

  const [receiptPath, setReceiptPath] = useState(initialValues?.receipt_url ?? '');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrError, setOcrError] = useState('');
  const [isScanning, startScanning] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleSuggestCategory() {
    const amountNum = Number(amount);
    if (!amountNum || (!merchantName && !description)) return;

    startClassifying(async () => {
      const result = await classifyExpenseCategory({
        merchant_name: merchantName || undefined,
        description: description || undefined,
        amount: amountNum,
        currency,
      });
      setSuggestionError(result.ok ? '' : result.error);
      if (result.ok) {
        setCategoryId(result.category_id);
        setSuggestion({
          name: result.category_name,
          confidence: result.confidence,
          source: result.source,
        });
      }
    });
  }

  function handleScanReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrError('');
    setOcrConfidence(null);

    startScanning(async () => {
      const compressed = await compressImageFile(file);
      const fd = new FormData();
      fd.append('receipt', compressed);

      const result = await scanReceiptAction(fd);
      if (!result.ok) {
        setOcrError(result.error);
        return;
      }

      const { data, receiptPath: path } = result;
      setReceiptPath(path);
      setOcrConfidence(data.confidence);
      if (data.merchant.name) setMerchantName(data.merchant.name);
      if (data.total > 0) setAmount(data.total.toFixed(2));
      if (data.currency) setCurrency(data.currency);
      if (data.date) setTransactionDate(data.date);
    });
  }

  function handleCategoryCreated({ category, group }: { category: CategoryRef; group: GroupRef }) {
    setAddedCategories((prev) => [...prev, { id: category.id, name: category.name, groupName: group.name }]);
    setAddedGroups((prev) => mergeGroup(prev, group));
    setCategoryId(category.id);
    setSuggestion(null);
  }

  const grouped = mergeById(categories, addedCategories).reduce<Record<string, CategoryOption[]>>((acc, c) => {
    (acc[c.groupName] ??= []).push(c);
    return acc;
  }, {});

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-red/10">
          <Receipt className="h-5 w-5 text-ff-red" aria-hidden="true" />
        </div>
        <CardTitle>{isEditing ? 'Editar gasto' : 'Nuevo gasto'}</CardTitle>
        <CardDescription>
          {isEditing
            ? 'Corrige los datos de este gasto'
            : 'Registra un gasto — MiCartera puede leer tu recibo y sugerir la categoría'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">

        <div className="space-y-2 rounded-md border border-border bg-card p-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleScanReceipt}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
          >
            {isScanning ? 'Leyendo recibo...' : '📷 Escanear recibo'}
          </Button>
          {ocrConfidence !== null && (
            <p className="text-xs text-ff-green">
              ✓ Recibo leído ({Math.round(ocrConfidence * 100)}% confianza) — revisa los campos antes de
              guardar
            </p>
          )}
          {ocrError && <p className="text-xs text-ff-red">{ocrError}</p>}
        </div>

        <form action={isEditing ? editExpenseAction : createExpenseAction} className="space-y-4">
          {isEditing && <input type="hidden" name="expense_id" value={initialValues.id} />}
          <input type="hidden" name="payment_method" value={paymentMethod} />
          <input type="hidden" name="receipt_url" value={receiptPath || ''} />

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
                readOnly={locked}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="currency">Moneda</Label>
              <select
                id="currency"
                name={locked ? undefined : 'currency'}
                required
                disabled={locked}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
              {locked && <input type="hidden" name="currency" value={currency} />}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="merchant_name">Comercio</Label>
            <Input
              id="merchant_name"
              name="merchant_name"
              placeholder="Super Selectos, Starbucks..."
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Descripción (opcional)</Label>
            <Input
              id="description"
              name="description"
              placeholder="¿En qué gastaste?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSuggestCategory}
              disabled={isClassifying || (!merchantName && !description) || !amount}
            >
              {isClassifying ? 'Consultando a MiCartera...' : '✨ Sugerir categoría'}
            </Button>
            <AiAssistNote>Si necesita IA, gasta 1 ayuda de tu plan. Con un comercio que ya usas es gratis.</AiAssistNote>
            {suggestionError && (
              <p role="alert" className="text-xs text-ff-red">
                {suggestionError}
              </p>
            )}
            {suggestion && (
              <p className="text-xs text-muted-foreground">
                {suggestion.source === 'history' ? 'La que usas con este comercio' : 'MiCartera sugiere'}:{' '}
                <span className="text-ff-green">{suggestion.name}</span>
                {suggestion.source === 'ai' && ` (${Math.round(suggestion.confidence * 100)}% confianza)`}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category_id">Categoría</Label>
            <select
              id="category_id"
              name="category_id"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Sin categoría</option>
              {Object.entries(grouped).map(([group, cats]) => (
                <optgroup key={group} label={group}>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <CategoryQuickAdd
              mode="subcategory"
              groups={addedGroups.reduce(mergeGroup, categoryGroups)}
              onCreated={handleCategoryCreated}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Método de pago</Label>
            <SegmentedToggle
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={[
                { value: 'account', label: 'Cuenta', disabled: locked },
                { value: 'card', label: 'Tarjeta', disabled: cards.length === 0 },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            {paymentMethod === 'account' ? (
              <div className="space-y-1.5">
                <Label htmlFor="account_id">Cuenta</Label>
                <select
                  id="account_id"
                  name="account_id"
                  required={paymentMethod === 'account'}
                  defaultValue={initialValues?.account_id}
                  className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="card_id">Tarjeta</Label>
                <select
                  id="card_id"
                  name={locked ? undefined : 'card_id'}
                  required={paymentMethod === 'card'}
                  disabled={locked}
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.currency})
                    </option>
                  ))}
                </select>
                {locked && <input type="hidden" name="card_id" value={cardId} />}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="transaction_date">Fecha</Label>
              <Input
                id="transaction_date"
                name="transaction_date"
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
              />
            </div>
          </div>

          {paymentMethod === 'account' && accounts.length === 0 && (
            <p className="text-xs text-ff-red">
              No tienes cuentas activas. Crea una primero en Cuentas.
            </p>
          )}

          {!isEditing && paymentMethod === 'card' && selectedCard?.cardType === 'credit' && (
            <InstallmentFields
              amount={amount}
              currency={currency}
              purchaseDate={transactionDate}
              cutDay={selectedCard.cutDay}
            />
          )}
          {installmentPlan && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              Esta compra se paga en {installmentPlan.count} cuotas de {installmentPlan.amount}{' '}
              {installmentPlan.rate ? `al ${installmentPlan.rate} % anual` : 'sin intereses'}. El monto, la moneda y la tarjeta no se pueden cambiar; si te equivocaste,
              elimínala y regístrala de nuevo.
            </p>
          )}

          <SpaceSelect spaces={spaces} defaultValue={initialValues?.collab_space_id} />

          {!isEditing && <RepeatCheckbox defaultChecked={repeat} />}

          <SubmitButton
            className="w-full"
            disabled={
              (paymentMethod === 'account' && accounts.length === 0) ||
              (paymentMethod === 'card' && cards.length === 0)
            }
          >
            {isEditing ? 'Guardar cambios' : 'Guardar gasto'}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
