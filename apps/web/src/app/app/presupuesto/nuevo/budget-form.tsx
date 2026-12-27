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
import { PieChart } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { SegmentedToggle } from '@/components/segmented-toggle';
import { SpaceSelect } from '@/components/space-select';
import { createBudgetAction, editBudgetAction } from '@/lib/budgets/actions';
import { CategoryQuickAdd } from '@/components/category-quick-add';
import type { CategoryRef, GroupRef } from '@/lib/categories/quick-types';
import { mergeById } from '@/lib/merge-by-id';
import type { MySpace } from '@/lib/collab/get-my-spaces';

interface CategoryOption {
  id: string;
  name: string;
  icon: string | null;
  avgSpent: number;
}

export interface BudgetInitialValues {
  id: string;
  mode: string;
  total_income_expected: string;
  allocations: Record<string, string>;
  thresholds?: Record<string, number>;
  collab_space_id?: string;
}

const THRESHOLDS = [50, 70, 80, 90];
const DEFAULT_THRESHOLD = 80;

const MODES = [
  { value: 'zero_based', label: 'Zero-Based', description: 'Cada dólar recibe asignación. Máximo control.' },
  { value: 'flexible', label: 'Flexible', description: 'Límites por categoría, sin ceremonia diaria.' },
  { value: '50_30_20', label: '50/30/20', description: 'Necesidades / deseos / ahorro.' },
];

/** Lo que sobró el mes anterior, para ofrecer sumarlo a este. */
export interface CarryOption {
  month: string;
  byCategory: Record<string, number>;
  checked: boolean;
}

export function BudgetForm({
  categories,
  suggestedIncome,
  spaces,
  initialValues,
  carry,
}: {
  carry?: CarryOption | null;
  categories: CategoryOption[];
  suggestedIncome: number;
  spaces: MySpace[];
  initialValues?: BudgetInitialValues;
}) {
  const isEditing = !!initialValues;

  const [mode, setMode] = useState(initialValues?.mode ?? 'flexible');
  const [totalIncome, setTotalIncome] = useState(
    initialValues?.total_income_expected ?? suggestedIncome.toFixed(2),
  );
  const [allocations, setAllocations] = useState<Record<string, string>>(
    initialValues?.allocations ?? {},
  );

  const [thresholds, setThresholds] = useState<Record<string, number>>(initialValues?.thresholds ?? {});
  const [rollover, setRollover] = useState(carry?.checked ?? false);

  // Grupos agregados desde este mismo formulario (se suman a los que llegaron del servidor).
  const [addedCategories, setAddedCategories] = useState<CategoryOption[]>([]);

  function handleCategoryCreated({ group }: { category: CategoryRef; group: GroupRef }) {
    setAddedCategories((prev) =>
      [...categories, ...prev].some((c) => c.id === group.id)
        ? prev
        : [...prev, { id: group.id, name: group.name, icon: group.icon, avgSpent: 0 }],
    );
  }

  const totalAllocated = Object.values(allocations).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const unallocated = Number(totalIncome || 0) - totalAllocated;

  const monthLabel = new Date().toLocaleDateString('es-SV', { month: 'long', year: 'numeric' });

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
          <PieChart className="h-5 w-5 text-ff-green" aria-hidden="true" />
        </div>
        <CardTitle>{isEditing ? 'Editar presupuesto' : 'Nuevo presupuesto'}</CardTitle>
        <CardDescription>Presupuesto de {monthLabel}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">

        <form action={isEditing ? editBudgetAction : createBudgetAction} className="space-y-4">
          {isEditing && <input type="hidden" name="budget_id" value={initialValues.id} />}
          <input type="hidden" name="mode" value={mode} />

          <div className="space-y-1.5">
            <Label>Modo</Label>
            <SegmentedToggle
              value={mode}
              onChange={setMode}
              className="grid grid-cols-1 sm:grid-cols-3"
              options={MODES}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="total_income_expected">Ingreso esperado del mes</Label>
            <Input
              id="total_income_expected"
              name="total_income_expected"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={totalIncome}
              onChange={(e) => setTotalIncome(e.target.value)}
            />
          </div>

          {carry && (
            <div className="space-y-1">
              <input type="hidden" name="rollover_offered" value="1" />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="rollover_unspent"
                  className="h-4 w-4"
                  checked={rollover}
                  onChange={(e) => setRollover(e.target.checked)}
                />
                Sumar lo que sobró de {carry.month}
              </label>
              <p className="text-xs text-muted-foreground">
                Se suma al límite de cada categoría a la que le pongas un monto. Lo gastado de más no se descuenta.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label>Asignación por categoría</Label>
            {mergeById(categories, addedCategories).map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <input type="hidden" name="category_id" value={c.id} />
                <div className="flex-1">
                  <p className="text-sm">
                    {c.icon} {c.name}
                  </p>
                  {c.avgSpent > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Promedio 3 meses: ${c.avgSpent.toFixed(2)}
                    </p>
                  )}
                  {carry && rollover && (carry.byCategory[c.id] ?? 0) > 0 && (
                    <p className="text-xs text-ff-green">
                      Sobró en {carry.month}: <span>${carry.byCategory[c.id]!.toFixed(2)}</span>
                    </p>
                  )}
                </div>
                <Input
                  name="allocated_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  className="w-28"
                  value={allocations[c.id] ?? ''}
                  onChange={(e) => setAllocations((prev) => ({ ...prev, [c.id]: e.target.value }))}
                />
                {/* Siempre se envía, también oculto, para que cada campo quede en el orden de su categoría. */}
                <label
                  className={
                    Number(allocations[c.id]) > 0
                      ? 'flex w-full items-center justify-end gap-2 text-xs text-muted-foreground'
                      : 'hidden'
                  }
                >
                  Avisarme al
                  <select
                    name="warning_threshold"
                    aria-label={`Avisarme cuando gaste este porcentaje de ${c.name}`}
                    className="h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground"
                    value={thresholds[c.id] ?? DEFAULT_THRESHOLD}
                    onChange={(e) => setThresholds((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))}
                  >
                    {[...new Set([...THRESHOLDS, thresholds[c.id] ?? DEFAULT_THRESHOLD])]
                      .sort((a, b) => a - b)
                      .map((value) => (
                        <option key={value} value={value}>
                          {value} %
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            ))}
            <CategoryQuickAdd mode="group" triggerLabel="Agregar categoría al presupuesto" onCreated={handleCategoryCreated} />
          </div>

          <div className="rounded-md border border-border bg-card px-4 py-3 text-sm">
            <p>Asignado: ${totalAllocated.toFixed(2)}</p>
            <p className={unallocated < 0 ? 'text-ff-red' : 'text-ff-green'}>
              {unallocated >= 0 ? 'Sin asignar' : 'Sobre-asignado'}: ${Math.abs(unallocated).toFixed(2)}
            </p>
            {mode === 'zero_based' && Math.abs(unallocated) > 0.01 && (
              <p className="mt-1 text-xs text-ff-yellow">
                Zero-Based funciona mejor si asignas el 100% del ingreso.
              </p>
            )}
          </div>

          <SpaceSelect spaces={spaces} defaultValue={initialValues?.collab_space_id} />

          <SubmitButton className="w-full">{isEditing ? 'Guardar cambios' : 'Crear presupuesto'}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
