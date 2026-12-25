import type { DebtPayoffInput, DebtPayoffResult, DebtScope } from '@flowfinance/shared/utils';
import type { Report } from '@/lib/reports/types';
import { SCOPE_LABELS } from './scope';

export interface PayoffDebt extends DebtPayoffInput {
  name: string;
}

export interface PayoffPlan {
  label: string;
  result: DebtPayoffResult;
}

/** «ene 2027» para el mes `month` del plan; el mes 1 es el que sigue a `today`. */
export function planMonth(today: string, month: number): string {
  const [year, current] = today.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(year, current - 1 + month, 1));
  const name = date.toLocaleDateString('es-SV', { month: 'short', timeZone: 'UTC' });
  return `${name.replace('.', '')} ${date.getUTCFullYear()}`;
}

const cents = (value: number) => Math.round(value * 100);
const sum = (values: number[]) => values.reduce((total, value) => total + cents(value), 0) / 100;

/** El plan elegido, listo para exportar: orden de ataque, resumen por mes y, en Excel, cada pago de cada deuda. */
export function payoffReport({
  debts,
  plan,
  other,
  extraMonthly,
  scope,
  currency,
  today,
}: {
  debts: readonly PayoffDebt[];
  plan: PayoffPlan;
  /** La otra estrategia, para comparar. */
  other: PayoffPlan;
  extraMonthly: number;
  scope: DebtScope;
  currency: string;
  today: string;
}): Report {
  const { result } = plan;
  const byId = new Map(debts.map((debt) => [debt.id, debt]));
  const ordered = result.order.map((id) => byId.get(id)!);
  const lines = result.schedule.flatMap(({ month, lines: all }) =>
    all.map((line) => ({ month, ...line })),
  );
  const interestOf = (id: string) =>
    sum(lines.filter((line) => line.id === id).map((line) => line.interest));
  const starting = sum(debts.map((debt) => debt.current_balance));
  const months = result.months_to_freedom ?? 0;

  return {
    title: 'Plan para salir de deudas',
    fileName: 'plan-deudas',
    subtitle: scope === 'all' ? plan.label : `${plan.label} · ${SCOPE_LABELS[scope]}`,
    kpis: [
      { label: 'Meses para terminar', value: months, type: 'count' },
      { label: 'Último pago', value: planMonth(today, months), type: 'text' },
      {
        label: 'Intereses que pagarás',
        value: result.total_interest_paid,
        type: 'money',
        currency,
      },
      { label: 'Extra cada mes', value: extraMonthly, type: 'money', currency },
    ],
    charts: [
      {
        kind: 'columns',
        title: 'Saldo que queda',
        type: 'money',
        currency,
        ...balancePoints(result, starting, today),
      },
    ],
    tables: [
      {
        title: 'Orden de ataque',
        currency,
        columns: [
          { label: 'Deuda', type: 'text' },
          { label: 'Tasa anual', type: 'percent' },
          { label: 'Se termina en', type: 'text' },
          { label: 'Saldo de hoy', type: 'money' },
          { label: 'Cuota mínima', type: 'money' },
          { label: 'Intereses', type: 'money' },
        ],
        rows: [
          ...ordered.map((debt, i) => ({
            cells: [
              `${i + 1}. ${debt.name}`,
              debt.interest_rate_annual,
              planMonth(today, result.payoff_month_by_debt[debt.id] ?? months),
              debt.current_balance,
              debt.monthly_payment,
              interestOf(debt.id),
            ],
          })),
          {
            kind: 'total' as const,
            cells: [
              'Total',
              null,
              null,
              starting,
              sum(debts.map((debt) => debt.monthly_payment)),
              result.total_interest_paid,
            ],
          },
        ],
      },
      {
        title: 'Mes a mes',
        currency,
        columns: [
          { label: 'Mes', type: 'text' },
          { label: 'Pagas', type: 'money' },
          { label: 'De eso, intereses', type: 'money' },
          { label: 'Saldo al final', type: 'money' },
        ],
        rows: result.schedule.map(({ month, lines: all }) => ({
          cells: [
            planMonth(today, month),
            sum(all.map((line) => line.payment)),
            sum(all.map((line) => line.interest)),
            sum(all.map((line) => line.balance)),
          ],
        })),
      },
      {
        title: 'Pagos por deuda',
        currency,
        excelOnly: true,
        columns: [
          { label: 'Mes', type: 'text' },
          { label: 'Deuda', type: 'text' },
          { label: 'Pago', type: 'money' },
          { label: 'Intereses', type: 'money' },
          { label: 'Saldo al final', type: 'money' },
        ],
        rows: lines.map((line) => ({
          cells: [
            planMonth(today, line.month),
            byId.get(line.id)!.name,
            line.payment,
            line.interest,
            line.balance,
          ],
        })),
      },
    ],
    notes: [
      comparison(plan, other, currency),
      'Es una simulación: supone que las tasas no cambian, que pagas lo mismo cada mes y que no te endeudas más.',
    ],
  };
}

/** Hasta 12 puntos repartidos en el plan, el último siempre en cero. */
function balancePoints(result: DebtPayoffResult, starting: number, today: string) {
  const step = Math.max(1, Math.ceil(result.schedule.length / 11));
  const points = result.schedule.filter(
    ({ month }) => month % step === 0 || month === result.schedule.length,
  );
  return {
    labels: ['Hoy', ...points.map(({ month }) => planMonth(today, month))],
    series: [
      {
        label: 'Saldo',
        color: 'expense' as const,
        values: [starting, ...points.map((point) => sum(point.lines.map((line) => line.balance)))],
      },
    ],
  };
}

function comparison(plan: PayoffPlan, other: PayoffPlan, currency: string): string {
  const money = (value: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(value);
  if (other.result.months_to_freedom === null) {
    return `Con ${other.label} y el mismo extra, las deudas no se terminan de pagar.`;
  }
  const saved = sum([other.result.total_interest_paid, -plan.result.total_interest_paid]);
  const months = `${other.result.months_to_freedom} meses`;
  if (saved === 0) return `Con ${other.label} pagarías los mismos intereses, en ${months}.`;
  return `Con ${other.label} pagarías ${money(Math.abs(saved))} ${saved > 0 ? 'más' : 'menos'} de intereses, en ${months}.`;
}
