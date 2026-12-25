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
import { Repeat } from 'lucide-react';
import { CategoryQuickAdd } from '@/components/category-quick-add';
import { mergeGroup } from '@/lib/categories/options';
import { mergeById } from '@/lib/merge-by-id';
import type { CategoryRef, GroupRef } from '@/lib/categories/quick-types';
import { SubmitButton } from '@/components/submit-button';
import { createSubscriptionAction, editSubscriptionAction } from '@/lib/subscriptions/actions';
import { todayIn } from '@flowfinance/shared/utils';

interface CategoryOption {
  id: string;
  name: string;
}

export interface SubscriptionInitialValues {
  id: string;
  service_name: string;
  plan: string;
  amount: string;
  currency: string;
  frequency: string;
  next_charge_date: string;
  start_date: string;
  category_id: string;
  cancel_url: string;
  notes: string;
  usage_score: string;
  is_active: boolean;
}

const FREQUENCIES = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'biweekly', label: 'Quincenal' },
  { value: 'monthly', label: 'Mensual' },
  { value: 'bimonthly', label: 'Bimestral' },
  { value: 'quarterly', label: 'Trimestral' },
  { value: 'semiannual', label: 'Semestral' },
  { value: 'annual', label: 'Anual' },
];

export function SubscriptionForm({
  categories,
  categoryGroups,
  initialValues,
}: {
  categories: CategoryOption[];
  /** Grupos que se ofrecen al agregar una categoría desde este formulario. */
  categoryGroups: GroupRef[];
  initialValues?: SubscriptionInitialValues;
}) {
  const isEditing = !!initialValues;
  const [categoryId, setCategoryId] = useState(initialValues?.category_id ?? '');
  // Categorías y grupos agregados desde este mismo formulario (se suman a los que llegaron del servidor).
  const [addedCategories, setAddedCategories] = useState<CategoryOption[]>([]);
  const [addedGroups, setAddedGroups] = useState<GroupRef[]>([]);

  function handleCategoryCreated({ category, group }: { category: CategoryRef; group: GroupRef }) {
    setAddedCategories((prev) => [...prev, { id: category.id, name: category.name }]);
    setAddedGroups((prev) => mergeGroup(prev, group));
    setCategoryId(category.id);
  }

  const today = todayIn(null);

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-red/10">
          <Repeat className="h-5 w-5 text-ff-red" aria-hidden="true" />
        </div>
        <CardTitle>{isEditing ? 'Editar suscripción' : 'Nueva suscripción'}</CardTitle>
        <CardDescription>
          {isEditing ? 'Ajusta los detalles' : 'Registra un servicio que se cobra periódicamente'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">

        <form action={isEditing ? editSubscriptionAction : createSubscriptionAction} className="space-y-4">
          {isEditing && <input type="hidden" name="subscription_id" value={initialValues.id} />}

          <div className="space-y-1.5">
            <Label htmlFor="service_name">Servicio</Label>
            <Input
              id="service_name"
              name="service_name"
              required
              placeholder="Netflix"
              defaultValue={initialValues?.service_name}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan">Plan (opcional)</Label>
            <Input id="plan" name="plan" placeholder="Premium" defaultValue={initialValues?.plan} />
          </div>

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
                defaultValue={initialValues?.amount}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="currency">Moneda</Label>
              <Input id="currency" name="currency" required maxLength={3} defaultValue={initialValues?.currency ?? 'USD'} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="frequency">Frecuencia</Label>
            <select
              id="frequency"
              name="frequency"
              required
              defaultValue={initialValues?.frequency ?? 'monthly'}
              className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {FREQUENCIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="start_date">Desde</Label>
              <Input
                id="start_date"
                name="start_date"
                type="date"
                required
                defaultValue={initialValues?.start_date ?? today}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="next_charge_date">Próximo cobro</Label>
              <Input
                id="next_charge_date"
                name="next_charge_date"
                type="date"
                required
                defaultValue={initialValues?.next_charge_date ?? today}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category_id">Categoría (opcional)</Label>
            <select
              id="category_id"
              name="category_id"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Sin categoría</option>
              {mergeById(categories, addedCategories).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <CategoryQuickAdd
              mode="subcategory"
              groups={addedGroups.reduce(mergeGroup, categoryGroups)}
              onCreated={handleCategoryCreated}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cancel_url">Enlace para cancelar (opcional)</Label>
            <Input id="cancel_url" name="cancel_url" placeholder="https://..." defaultValue={initialValues?.cancel_url} />
          </div>

          {isEditing && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="usage_score">¿Qué tanto la usas? (1-5, opcional)</Label>
                <Input
                  id="usage_score"
                  name="usage_score"
                  type="number"
                  min="1"
                  max="5"
                  defaultValue={initialValues.usage_score}
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="is_active"
                  name="is_active"
                  type="checkbox"
                  defaultChecked={initialValues.is_active}
                  className="h-4 w-4 rounded border-border"
                />
                <Label htmlFor="is_active" className="cursor-pointer font-normal">
                  Sigue activa
                </Label>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="notes">Notas (opcional)</Label>
            <Input id="notes" name="notes" defaultValue={initialValues?.notes} />
          </div>

          <SubmitButton className="w-full">{isEditing ? 'Guardar cambios' : 'Crear suscripción'}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
