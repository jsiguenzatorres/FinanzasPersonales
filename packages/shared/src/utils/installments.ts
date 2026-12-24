import { nextOccurrenceOfDayOfMonth } from './next-occurrence';

/**
 * Compras a cuotas sin intereses con tarjeta de crédito.
 *
 * El banco reserva el monto completo del cupo desde el primer día (el saldo de la tarjeta sube por el total) pero
 * solo cobra cada cuota en su corte. Aquí no se guarda nada por cuota: las ya facturadas se calculan a partir de
 * las fechas, así que no hay filas que mantener al pasar cada corte ni que se desincronicen.
 *
 * Todo son funciones puras sobre fechas ISO (YYYY-MM-DD) y montos; el dinero se suma en centavos para no arrastrar
 * errores de coma flotante.
 */

/** Mínimo y máximo de cuotas que acepta la app (la base acepta hasta 120). */
export const MIN_INSTALLMENTS = 2;
export const MAX_INSTALLMENTS = 60;

/** Lo que hace falta de un plan para calcular su avance. Es un subconjunto de la fila `cc_installment_plans`. */
export interface InstallmentPlanLike {
  total_amount: number;
  installments_count: number;
  installment_amount: number;
  /** Fecha del corte en que se factura la primera cuota. */
  first_billing_date: string;
  status: string;
}

export interface InstallmentPlanProgress {
  /** Cuotas ya facturadas (su corte ya pasó o es hoy). */
  billed: number;
  /** Cuotas que faltan por facturar. */
  remaining: number;
  /** Lo que falta por facturar: el banco todavía no lo cobra, pero ya ocupa el cupo. */
  pending_amount: number;
  /** Fecha del próximo corte en que se factura una cuota; null si ya se facturaron todas. */
  next_billing_date: string | null;
  /** Valor de esa próxima cuota; null si ya se facturaron todas. */
  next_amount: number | null;
  /** Todas las cuotas ya se facturaron. */
  completed: boolean;
}

const cents = (amount: number): number => Math.round(amount * 100);
const fromCents = (value: number): number => value / 100;

function parseIso(iso: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new RangeError(`Fecha inválida: ${iso}`);
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function toIso(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/**
 * Reparte el total en `count` cuotas: cada una es el total entre las cuotas redondeado a centavos y la ÚLTIMA
 * absorbe la diferencia (100 en 3 cuotas: 33.33, 33.33 y 33.34). Es la misma regla que la base exige.
 */
export function splitInstallments(
  total: number,
  count: number,
): { installment_amount: number; last_amount: number } {
  if (!Number.isInteger(count) || count < MIN_INSTALLMENTS) {
    throw new RangeError('Una compra a cuotas necesita al menos 2 cuotas');
  }
  if (!(total > 0)) throw new RangeError('El total debe ser mayor a 0');
  const totalCents = cents(total);
  const base = Math.round(totalCents / count);
  return {
    installment_amount: fromCents(base),
    last_amount: fromCents(totalCents - base * (count - 1)),
  };
}

/**
 * Fecha del corte en que se factura la cuota número `index` (0 = la primera). Cada una cae un mes después de la
 * anterior, con el día de la primera; si el mes no lo tiene (31 en febrero) se usa su último día, sin arrastrar
 * ese ajuste a los meses siguientes.
 */
export function billingDate(firstBillingDate: string, index: number): string {
  const { year, month, day } = parseIso(firstBillingDate);
  const absolute = month + index;
  const targetYear = year + Math.floor(absolute / 12);
  const targetMonth = ((absolute % 12) + 12) % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return toIso(targetYear, targetMonth, Math.min(day, daysInMonth));
}

/**
 * Primer corte que se propone para una compra: el próximo corte de la tarjeta desde la fecha de la compra
 * (si la compra cae justo en el día de corte, ese mismo día). Algunos bancos facturan la primera cuota en el ciclo
 * siguiente, por eso el usuario puede cambiarlo.
 */
export function proposedFirstBillingDate(purchaseDate: string, cutDay: number): string {
  const { year, month, day } = parseIso(purchaseDate);
  return nextOccurrenceOfDayOfMonth(cutDay, new Date(Date.UTC(year, month, day)));
}

/** Avance de un plan a una fecha: cuántas cuotas ya se facturaron y cuánto falta por facturar. */
export function planProgress(plan: InstallmentPlanLike, today: string): InstallmentPlanProgress {
  const count = plan.installments_count;
  let billed = 0;
  while (billed < count && billingDate(plan.first_billing_date, billed) <= today) billed++;

  const totalCents = cents(plan.total_amount);
  const cuotaCents = cents(plan.installment_amount);
  const billedCents = billed >= count ? totalCents : billed * cuotaCents;
  const completed = billed >= count;
  const lastCents = totalCents - cuotaCents * (count - 1);

  return {
    billed,
    remaining: count - billed,
    pending_amount: fromCents(totalCents - billedCents),
    next_billing_date: completed ? null : billingDate(plan.first_billing_date, billed),
    next_amount: completed ? null : fromCents(billed === count - 1 ? lastCents : cuotaCents),
    completed,
  };
}

/**
 * Estado que le corresponde a un plan que no está cancelado, a una fecha: «completed» si ya se facturaron todas las
 * cuotas, «active» si todavía falta alguna. Ignora el `status` guardado (un plan cancelado lo decide quien llama).
 */
export function planStatusAt(plan: InstallmentPlanLike, today: string): 'active' | 'completed' {
  return planProgress(plan, today).completed ? 'completed' : 'active';
}

/** Suma de lo que falta por facturar de los planes ACTIVOS (los cancelados ya no reservan nada aparte). */
export function pendingToBill(plans: InstallmentPlanLike[], today: string): number {
  let total = 0;
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    total += cents(planProgress(plan, today).pending_amount);
  }
  return fromCents(total);
}

/**
 * Lo que el banco cobra de verdad en el próximo pago: el saldo menos lo que todavía no se factura. Sin cuotas,
 * es el saldo. Nunca baja de 0.
 */
export function dueNow(balance: number, plans: InstallmentPlanLike[], today: string): number {
  return Math.max(0, fromCents(cents(balance) - cents(pendingToBill(plans, today))));
}
