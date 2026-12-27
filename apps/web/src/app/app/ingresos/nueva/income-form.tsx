'use client';

import { useState, useTransition } from 'react';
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
import { TrendingUp } from 'lucide-react';
import type { CatalogOption } from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { RepeatCheckbox } from '@/components/repeat-link';
import { SubmitButton } from '@/components/submit-button';
import { calculateSvPayrollDeductions, todayIn } from '@flowfinance/shared/utils';
import { createIncomeAction, editIncomeAction } from '@/lib/income/actions';
import {
  NO_DEDUCTIONS,
  SALARY_DEDUCTIONS,
  otherDeductions,
  type SalaryDeduction,
  type SalaryDeductionFields,
} from '@/lib/income/deductions';
import { classifyIncomeType, type IncomeTypeSuggestion } from '@/lib/income/classify';
import { AiAssistNote } from '@/components/finn/ai-assist-note';

interface Currency {
  code: string;
  name: string;
}

interface Account {
  id: string;
  name: string;
  currency: string;
}

interface GoalOption {
  id: string;
  name: string;
  auto_contribution_pct: number;
}

export interface IncomeInitialValues {
  id: string;
  /** Tipo del catálogo del usuario. */
  income_type_id: string | null;
  source_name: string;
  gross_amount: string;
  net_amount: string;
  currency: string;
  income_date: string;
  account_id: string;
  is_collected: boolean;
  expected_date?: string;
  notes?: string;
  /** ISSS, AFP y renta guardados; vacíos si no se conocen. */
  deductions?: SalaryDeductionFields;
}

export function IncomeForm({
  incomeTypes,
  currencies,
  accounts,
  goals,
  initialValues,
  repeat,
}: {
  /** Tipos de ingreso del usuario (catálogo editable). Al editar incluye el del ingreso aunque esté oculto. */
  incomeTypes: CatalogOption[];
  currencies: Currency[];
  accounts: Account[];
  goals: GoalOption[];
  initialValues?: IncomeInitialValues;
  /** Llega desde «Movimientos fijos»: «Se repite» ya viene marcado. */
  repeat?: boolean;
}) {
  const isEditing = !!initialValues;

  // El tipo elegido lo lleva este formulario (no solo el selector) para que MiCartera pueda sugerir uno.
  const [typeId, setTypeId] = useState(initialValues?.income_type_id ?? incomeTypes[0]?.id ?? '');
  // Solo «Ingreso laboral» (nómina) ofrece el cálculo de ISSS, AFP e ISR; los demás tipos no.
  const [behavior, setBehavior] = useState<string | null>(() => {
    const selected = incomeTypes.find((t) => t.id === (initialValues?.income_type_id ?? incomeTypes[0]?.id));
    return selected?.behavior ?? null;
  });
  const [currency, setCurrency] = useState(initialValues?.currency ?? 'USD');
  const [sourceName, setSourceName] = useState(initialValues?.source_name ?? '');
  const [notes, setNotes] = useState(initialValues?.notes ?? '');
  const [suggestion, setSuggestion] = useState<IncomeTypeSuggestion | null>(null);
  const [suggestionError, setSuggestionError] = useState('');
  const [isClassifying, startClassifying] = useTransition();
  const [grossAmount, setGrossAmount] = useState(initialValues?.gross_amount ?? '');
  const [netAmount, setNetAmount] = useState(initialValues?.net_amount ?? '');
  const [deductions, setDeductions] = useState(initialValues?.deductions ?? NO_DEDUCTIONS);
  const hasDeductions = Object.values(deductions).some((value) => value !== '');
  const other = otherDeductions(Number(grossAmount) || 0, Number(netAmount) || 0, deductions);
  const [isCollected, setIsCollected] = useState(initialValues?.is_collected ?? true);
  const [goalAllocation, setGoalAllocation] = useState<Record<string, string>>(() =>
    Object.fromEntries(goals.map((g) => [g.id, ''])),
  );
  const [allocationTouched, setAllocationTouched] = useState<Record<string, boolean>>({});

  function suggestedAmount(goal: GoalOption): string {
    const net = Number(netAmount) || 0;
    return net > 0 ? ((net * goal.auto_contribution_pct) / 100).toFixed(2) : '';
  }

  const allocationDisplay = (goalId: string, goal: GoalOption): string => {
    if (allocationTouched[goalId]) return goalAllocation[goalId] ?? '';
    return suggestedAmount(goal);
  };

  const allocationJson = JSON.stringify(
    Object.fromEntries(
      goals
        .map((g) => [g.id, Number(allocationTouched[g.id] ? goalAllocation[g.id] : suggestedAmount(g)) || 0])
        .filter(([, v]) => (v as number) > 0),
    ),
  );

  /** MiCartera sugiere el tipo a partir de la fuente y las notas; deja elegido el que propone y el usuario puede cambiarlo. */
  function handleSuggestType() {
    if (!sourceName.trim() || isClassifying) return;
    setSuggestionError('');
    startClassifying(async () => {
      const result = await classifyIncomeType({
        source_name: sourceName,
        notes: notes || undefined,
        amount: Number(netAmount) || Number(grossAmount) || 0,
        currency,
      });
      if (!result.ok) {
        setSuggestion(null);
        setSuggestionError(result.error);
        return;
      }
      setSuggestion(result.suggestion);
      setTypeId(result.suggestion.income_type_id);
      setBehavior(result.suggestion.behavior);
    });
  }

  function handleCalculateSv() {
    const gross = Number(grossAmount);
    if (!gross || gross <= 0) return;
    const result = calculateSvPayrollDeductions(gross);
    setNetAmount(result.netAmount.toFixed(2));
    setDeductions({ isss: result.isss.toFixed(2), afp: result.afp.toFixed(2), isr: result.isr.toFixed(2) });
  }

  /** Al corregir un descuento el neto lo sigue, salvo que haya otros descuentos: entonces manda el neto escrito. */
  function changeDeduction(type: SalaryDeduction, value: string) {
    const next = { ...deductions, [type]: value };
    setDeductions(next);
    const gross = Number(grossAmount) || 0;
    if (gross > 0 && (!netAmount || Math.abs(other) < 0.01)) {
      setNetAmount(Math.max(0, otherDeductions(gross, 0, next)).toFixed(2));
    }
  }

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
          <TrendingUp className="h-5 w-5 text-ff-green" aria-hidden="true" />
        </div>
        <CardTitle>{isEditing ? 'Editar ingreso' : 'Nuevo ingreso'}</CardTitle>
        <CardDescription>
          {isEditing ? 'Corrige los datos de este ingreso' : 'Registra un ingreso — laboral, freelance u otro'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">

        <form action={isEditing ? editIncomeAction : createIncomeAction} className="space-y-4">
          {isEditing && <input type="hidden" name="income_id" value={initialValues.id} />}
          {!isEditing && <input type="hidden" name="goal_allocation" value={allocationJson} />}

          <CatalogSelect
            kind="income_type"
            name="income_type_id"
            label="Tipo de ingreso"
            options={incomeTypes}
            value={typeId}
            required
            onChange={(option) => {
              setTypeId(option?.id ?? '');
              setBehavior(option?.behavior ?? null);
              setSuggestion(null); // el usuario eligió: la sugerencia ya no corresponde
            }}
          />

          <div className="space-y-1.5">
            <Label htmlFor="source_name">Fuente</Label>
            <Input
              id="source_name"
              name="source_name"
              required
              placeholder="Empresa X / Cliente Y"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSuggestType}
              disabled={isClassifying || !sourceName.trim()}
            >
              {isClassifying ? 'Consultando a MiCartera...' : '✨ Sugerir tipo con IA'}
            </Button>
            <AiAssistNote>Usa IA: gasta 1 ayuda de tu plan.</AiAssistNote>
            {suggestion && (
              <p className="text-xs text-muted-foreground">
                MiCartera sugiere: <span className="text-ff-green">{suggestion.label}</span> (
                {Math.round(suggestion.confidence * 100)}% de confianza)
                {suggestion.reasoning ? ` — ${suggestion.reasoning}` : ''}. Cámbialo si no te cuadra.
              </p>
            )}
            {suggestionError && (
              <p role="alert" className="text-xs text-ff-red">
                {suggestionError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="gross_amount">Monto bruto</Label>
              <Input
                id="gross_amount"
                name="gross_amount"
                type="number"
                step="0.01"
                min="0"
                required
                value={grossAmount}
                onChange={(e) => setGrossAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="net_amount">Monto neto</Label>
              <Input
                id="net_amount"
                name="net_amount"
                type="number"
                step="0.01"
                min="0"
                required
                value={netAmount}
                onChange={(e) => setNetAmount(e.target.value)}
              />
            </div>
          </div>

          {behavior === 'salary' && (
            <div className="space-y-2">
              <Button type="button" variant="outline" size="sm" onClick={handleCalculateSv}>
                Calcular deducciones SV (ISSS + AFP + ISR)
              </Button>
              <div className="grid grid-cols-3 gap-3">
                {SALARY_DEDUCTIONS.map(({ type, label }) => (
                  <div key={type} className="space-y-1.5">
                    <Label htmlFor={`deduction_${type}`}>{label}</Label>
                    <Input
                      id={`deduction_${type}`}
                      name={`deduction_${type}`}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={deductions[type]}
                      onChange={(e) => changeDeduction(type, e.target.value)}
                    />
                  </div>
                ))}
              </div>
              {hasDeductions && other <= -0.01 ? (
                <p role="alert" className="text-xs text-ff-red">
                  Suman ${Math.abs(other).toFixed(2)} más que la diferencia entre el bruto y el neto.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {hasDeductions && other >= 0.01 && `Otros descuentos: $${other.toFixed(2)}. `}
                  El cálculo es para el salario de un mes completo. Si tu boleta de pago dice otra cosa, corrige los montos.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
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
            <div className="space-y-1.5">
              <Label htmlFor="income_date">Fecha</Label>
              <Input
                id="income_date"
                name="income_date"
                type="date"
                required
                defaultValue={initialValues?.income_date ?? todayIn(null)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="account_id">Cuenta destino</Label>
            <select
              id="account_id"
              name="account_id"
              required
              defaultValue={initialValues?.account_id}
              className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
            {accounts.length === 0 && (
              <p className="text-xs text-ff-red">
                No tienes cuentas activas. Crea una primero en Cuentas.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              id="is_collected"
              name="is_collected"
              type="checkbox"
              checked={isCollected}
              onChange={(e) => setIsCollected(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            <Label htmlFor="is_collected" className="cursor-pointer font-normal">
              Ya lo cobré
            </Label>
          </div>

          {!isCollected && (
            <div className="space-y-1.5">
              <Label htmlFor="expected_date">Fecha esperada de cobro</Label>
              <Input
                id="expected_date"
                name="expected_date"
                type="date"
                required
                defaultValue={initialValues?.expected_date}
              />
            </div>
          )}

          {!isEditing && isCollected && goals.length > 0 && (
            <div className="space-y-2 rounded-md border border-border bg-card p-3">
              <p className="text-sm font-medium">Distribuir a metas</p>
              <p className="text-xs text-muted-foreground">
                Sugerido según el % automático de cada meta — ajústalo o ponlo en 0 si no quieres aportar.
              </p>
              {goals.map((g) => (
                <div key={g.id} className="flex items-center gap-3">
                  <Label htmlFor={`goal_${g.id}`} className="flex-1 font-normal">
                    {g.name} <span className="text-xs text-muted-foreground">({g.auto_contribution_pct}%)</span>
                  </Label>
                  <Input
                    id={`goal_${g.id}`}
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-28"
                    value={allocationDisplay(g.id, g)}
                    onChange={(e) => {
                      setAllocationTouched((prev) => ({ ...prev, [g.id]: true }));
                      setGoalAllocation((prev) => ({ ...prev, [g.id]: e.target.value }));
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="notes">Notas (opcional)</Label>
            <Input
              id="notes"
              name="notes"
              placeholder="Notas adicionales"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {!isEditing && <RepeatCheckbox defaultChecked={repeat} />}

          <SubmitButton className="w-full" disabled={accounts.length === 0}>
            {isEditing ? 'Guardar cambios' : 'Guardar ingreso'}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
