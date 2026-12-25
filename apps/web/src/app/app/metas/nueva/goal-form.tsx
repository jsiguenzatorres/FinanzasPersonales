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
import { Target } from 'lucide-react';
import type { CatalogOption } from '@flowfinance/shared/schemas';
import type { DebtSplit } from '@flowfinance/shared/utils';
import { CatalogSelect } from '@/components/catalog-select';
import { SubmitButton } from '@/components/submit-button';
import { SpaceSelect } from '@/components/space-select';
import { createGoalAction, editGoalAction } from '@/lib/goals/actions';
import type { GoalDebt } from '@/lib/goals/debts';
import type { MySpace } from '@/lib/collab/get-my-spaces';

interface AccountOption {
  id: string;
  name: string;
}

export interface GoalInitialValues {
  id: string;
  name: string;
  description: string;
  target_amount: string;
  account_id: string;
  target_date: string;
  monthly_contribution: string;
  auto_contribution_pct: string;
  priority: string;
  status: string;
  collab_space_id?: string;
  /** Tipo del catálogo con el que ya está la meta; vacío si no se puede saber (entonces no se cambia). */
  goal_type_id?: string;
  /** Tipo interno que ya tiene: manda mientras se deje el tipo como está. */
  type?: string;
  /** Deuda que la meta ya sigue y su saldo cuando se ligó. */
  debt_ref?: string;
  debt_start_balance?: number | null;
}

const DEBT_GROUPS = [
  { kind: 'debt', label: 'Créditos y préstamos' },
  { kind: 'card', label: 'Tarjetas de crédito' },
  { kind: 'manual', label: 'Otras deudas' },
] as const;

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function GoalForm({
  accounts,
  currency,
  spaces,
  goalTypes = [],
  debt,
  goalDebts = [],
  initialValues,
}: {
  accounts: AccountOption[];
  currency: string;
  spaces: MySpace[];
  /** Tipos de meta del usuario; al editar incluyen el que la meta ya tiene, aunque esté oculto. */
  goalTypes?: CatalogOption[];
  /** Lo que el usuario debe hoy, para fijar el objetivo de una meta de pagar deudas. */
  debt?: DebtSplit;
  /** Deudas con saldo que la meta puede seguir. */
  goalDebts?: GoalDebt[];
  initialValues?: GoalInitialValues;
}) {
  const isEditing = !!initialValues;
  const [target, setTarget] = useState(initialValues?.target_amount ?? '');
  const [behavior, setBehavior] = useState(
    () =>
      goalTypes.find((t) => t.id === (initialValues?.goal_type_id || goalTypes[0]?.id))?.behavior ??
      initialValues?.type ??
      null,
  );
  const debtTargets = debt
    ? [
        { label: 'Solo las propias', amount: debt.own },
        { label: 'Solo las de familiares o amigos', amount: debt.family },
        { label: 'Todas', amount: debt.family > 0 ? debt.total : 0 },
      ].filter((option) => option.amount > 0)
    : [];
  const [debtRef, setDebtRef] = useState(initialValues?.debt_ref ?? '');
  const linked =
    behavior === 'debt_payoff' ? goalDebts.find((option) => option.ref === debtRef) : undefined;
  /** Lo más que puede pedir la meta: lo que se debía al ligarla, o lo que se debe hoy si se liga ahora. */
  const linkedLimit =
    linked && linked.ref === initialValues?.debt_ref
      ? (initialValues.debt_start_balance ?? linked.balance)
      : linked?.balance;
  const amountIn = (amount: number, code: string) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: code }).format(amount);
  const [autoPct, setAutoPct] = useState(initialValues?.auto_contribution_pct ?? '');

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
          <Target className="h-5 w-5 text-ff-green" aria-hidden="true" />
        </div>
        <CardTitle>{isEditing ? 'Editar meta' : 'Nueva meta'}</CardTitle>
        <CardDescription>
          {isEditing
            ? 'Ajusta los detalles de tu meta'
            : 'Define cuánto quieres ahorrar y para qué'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form action={isEditing ? editGoalAction : createGoalAction} className="space-y-4">
          {isEditing && <input type="hidden" name="goal_id" value={initialValues.id} />}

          <div className="space-y-1.5">
            <Label htmlFor="name">Nombre</Label>
            <Input
              id="name"
              name="name"
              required
              placeholder="Fondo de emergencia"
              defaultValue={initialValues?.name}
            />
          </div>

          <CatalogSelect
            kind="goal_type"
            name="goal_type_id"
            label="Tipo"
            options={goalTypes}
            defaultValue={initialValues?.goal_type_id}
            onChange={(option) => setBehavior(option?.behavior ?? initialValues?.type ?? null)}
            // Una meta sin tipo reconocible no debe cambiar de tipo sin querer solo por guardar: se ofrece «dejar como está».
            emptyLabel={isEditing && !initialValues?.goal_type_id ? 'Dejar como está' : undefined}
            required={!isEditing || !!initialValues?.goal_type_id}
          />

          {behavior === 'debt_payoff' && goalDebts.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="debt_ref">Deuda que quieres pagar</Label>
              <select
                id="debt_ref"
                name="debt_ref"
                value={linked ? debtRef : ''}
                onChange={(e) => {
                  const next = goalDebts.find((option) => option.ref === e.target.value);
                  setDebtRef(e.target.value);
                  if (next) setTarget(next.balance.toFixed(2));
                }}
                className={SELECT_CLASS}
              >
                <option value="">Varias o ninguna en particular</option>
                {DEBT_GROUPS.map(({ kind, label }) => {
                  const options = goalDebts.filter((option) => option.kind === kind);
                  return (
                    options.length > 0 && (
                      <optgroup key={kind} label={label}>
                        {options.map((option) => (
                          <option key={option.ref} value={option.ref}>
                            {option.name} · {amountIn(option.balance, option.currency)}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
              <p className="text-xs text-muted-foreground">
                {linked
                  ? 'La meta avanzará sola cada vez que baje el saldo de esta deuda.'
                  : 'Si eliges una, la meta avanza sola con cada pago. Si no, registras los abonos a mano.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="target_amount">Monto objetivo</Label>
              <Input
                id="target_amount"
                name="target_amount"
                type="number"
                step="0.01"
                min="0.01"
                max={linkedLimit}
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </div>
            {!isEditing && !linked && (
              <div className="space-y-1.5">
                <Label htmlFor="currency">Moneda</Label>
                <Input
                  id="currency"
                  name="currency"
                  required
                  defaultValue={currency}
                  maxLength={3}
                />
              </div>
            )}
          </div>

          {behavior === 'debt_payoff' && !linked && debtTargets.length > 0 && (
            <div role="group" aria-label="Qué deudas quieres pagar" className="space-y-1.5">
              <p className="text-sm font-medium">¿Qué deudas quieres pagar?</p>
              {debtTargets.map((option) => {
                const amount = option.amount.toFixed(2);
                return (
                  <button
                    key={option.label}
                    type="button"
                    aria-pressed={Number(target) === option.amount}
                    onClick={() => setTarget(amount)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border px-3 text-left text-sm hover:bg-muted aria-pressed:border-foreground aria-pressed:ring-1 aria-pressed:ring-foreground"
                  >
                    <span>{option.label}</span>
                    <span className="shrink-0 font-mono">
                      {new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(
                        option.amount,
                      )}
                    </span>
                  </button>
                );
              })}
              <p className="text-xs text-muted-foreground">
                Pone en el monto objetivo lo que debes hoy. Puedes cambiarlo.
              </p>
            </div>
          )}

          {!linked && (
            <div className="space-y-1.5">
              <Label htmlFor="account_id">Cuenta donde ahorras (opcional)</Label>
              <select
                id="account_id"
                name="account_id"
                defaultValue={initialValues?.account_id ?? ''}
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Sin cuenta específica</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="target_date">Fecha límite (opcional)</Label>
              <Input
                id="target_date"
                name="target_date"
                type="date"
                defaultValue={initialValues?.target_date}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="monthly_contribution">Aporte mensual meta (opcional)</Label>
              <Input
                id="monthly_contribution"
                name="monthly_contribution"
                type="number"
                step="0.01"
                min="0"
                defaultValue={initialValues?.monthly_contribution}
              />
            </div>
          </div>

          {!linked && (
            <div className="space-y-1.5">
              <Label htmlFor="auto_contribution_pct">
                % automático de cada ingreso confirmado (opcional)
              </Label>
              <Input
                id="auto_contribution_pct"
                name="auto_contribution_pct"
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={autoPct}
                onChange={(e) => setAutoPct(e.target.value)}
                placeholder="Ej. 10"
              />
              <p className="text-xs text-muted-foreground">
                Cuando registres un ingreso ya cobrado, se sugerirá aportar este % a esta meta — tú
                confirmas el monto antes de guardar.
              </p>
            </div>
          )}

          {isEditing && (
            <div className="space-y-1.5">
              <Label htmlFor="status">Estado</Label>
              <select
                id="status"
                name="status"
                defaultValue={initialValues.status}
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="active">Activa</option>
                <option value="paused">Pausada</option>
                <option value="abandoned">Abandonada</option>
              </select>
            </div>
          )}

          <SpaceSelect spaces={spaces} defaultValue={initialValues?.collab_space_id} />

          <SubmitButton className="w-full">
            {isEditing ? 'Guardar cambios' : 'Crear meta'}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
