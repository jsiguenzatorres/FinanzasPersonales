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
 *
 * Con tasa mayor a 0 (compra a cuotas CON intereses; diseño en docs/modules/mod-15-tarjetas.md §5.7) la cuota es
 * nivelada y se reparte en capital e interés (`installmentSchedule`). Ahí `total_amount` es el CAPITAL financiado (lo
 * que se cargó a la tarjeta) y `installment_amount` la cuota; lo que se aparta del cupo («por facturar») es el
 * capital que aún no se factura. El interés de cada cuota entra al saldo de la tarjeta cuando el banco la factura, así
 * que `dueNow` solo es exacto si ese interés ya está registrado en el saldo. Sin tasa, todo funciona como siempre.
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
  /** Tasa anual nominal en % (ej. 24 para 24 %). Sin ella, o en 0, el plan es sin intereses. */
  interest_rate_annual?: number;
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

/** Cuántas cuotas ya se facturaron a una fecha (su corte ya pasó o es hoy). */
function billedCount(plan: InstallmentPlanLike, today: string): number {
  const count = plan.installments_count;
  let billed = 0;
  while (billed < count && billingDate(plan.first_billing_date, billed) <= today) billed++;
  return billed;
}

/** El plan lleva intereses (tasa mayor a 0). */
function hasInterest(plan: InstallmentPlanLike): boolean {
  return (plan.interest_rate_annual ?? 0) > 0;
}

/** Tabla de cuotas de un plan con intereses, tal como está guardado (capital, tasa, cuotas y cuota). */
function scheduleOf(plan: InstallmentPlanLike): InstallmentSchedule {
  return installmentSchedule(
    plan.total_amount,
    plan.interest_rate_annual ?? 0,
    plan.installments_count,
    plan.installment_amount,
  );
}

/**
 * Avance de un plan a una fecha: cuántas cuotas ya se facturaron y cuánto falta por facturar. En un plan con
 * intereses, `pending_amount` es el CAPITAL por facturar (lo que ocupa el cupo y el banco aún no cobra) y
 * `next_amount` la cuota completa (capital + interés); sin intereses es el reparto del total, como siempre.
 */
export function planProgress(plan: InstallmentPlanLike, today: string): InstallmentPlanProgress {
  const count = plan.installments_count;
  const billed = billedCount(plan, today);

  if (hasInterest(plan)) {
    const { rows } = scheduleOf(plan);
    const completed = billed >= count;
    return {
      billed,
      remaining: count - billed,
      pending_amount: completed
        ? 0
        : billed === 0
          ? plan.total_amount
          : rows[billed - 1]!.balance_after,
      next_billing_date: completed ? null : billingDate(plan.first_billing_date, billed),
      next_amount: completed ? null : rows[billed]!.payment,
      completed,
    };
  }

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

/** Una cuota de un plan con intereses: cuánto se paga, cuánto es capital y cuánto interés, y el capital que queda. */
export interface InstallmentScheduleRow {
  /** Número de cuota (1 = la primera). */
  number: number;
  /** Lo que cobra el banco en esa cuota: capital + interés. */
  payment: number;
  capital: number;
  interest: number;
  /** Capital que queda por pagar después de esa cuota. */
  balance_after: number;
}

export interface InstallmentSchedule {
  rows: InstallmentScheduleRow[];
  /** Cuota nivelada (la que se cobra en todas menos, a veces, la última). */
  installment_amount: number;
  /** La última cuota: absorbe el redondeo. */
  last_amount: number;
  /** Suma de los intereses de todas las cuotas. */
  total_interest: number;
  /** Capital + intereses: todo lo que se pagará. */
  total_payable: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Cuota nivelada de un préstamo francés (la misma fórmula y redondeo que `computeAmortization`, interés compuesto). */
function levelPayment(capital: number, monthlyRate: number, count: number): number {
  if (monthlyRate === 0) return round2(capital / count);
  const growth = Math.pow(1 + monthlyRate, count);
  return round2((capital * monthlyRate * growth) / (growth - 1));
}

/**
 * Condiciones con las que se guarda un plan con intereses: la tabla de cuotas de `installmentSchedule`, con la cuota
 * subida un centavo si el redondeo la dejara por debajo de lo que hace falta para cubrir el capital (la base exige
 * cuota × cuotas ≥ capital; solo pasa con tasas minúsculas). Es lo que se muestra antes de guardar y lo que se guarda.
 */
export function financedTerms(
  capital: number,
  annualRatePct: number,
  count: number,
): InstallmentSchedule {
  const schedule = installmentSchedule(capital, annualRatePct, count);
  if (annualRatePct <= 0 || cents(schedule.installment_amount) * count >= cents(capital)) {
    return schedule;
  }
  const enough = fromCents(Math.ceil(cents(capital) / count));
  return installmentSchedule(capital, annualRatePct, count, enough);
}

/**
 * Tabla de cuotas de una compra a cuotas: en cada una, el interés es la tasa mensual (tasa anual / 12) sobre el
 * capital que aún se debe, y el resto de la cuota amortiza capital. La ÚLTIMA cuota paga todo el capital que queda
 * (absorbe el redondeo), así que el capital de todas las filas suma exacto el capital financiado.
 *
 * Es la misma matemática que los préstamos con interés compuesto (`computeAmortization`): con la cuota calculada
 * dan los mismos números. `installmentAmount` permite usar la cuota que realmente cobra el banco (o la guardada en el
 * plan) en lugar de la calculada; si no alcanza a cubrir el interés de una cuota, esa cuota no amortiza capital.
 * Con tasa 0 es el reparto sin intereses (`splitInstallments`). Lanza `RangeError` con datos imposibles.
 */
export function installmentSchedule(
  capital: number,
  annualRatePct: number,
  count: number,
  installmentAmount?: number,
): InstallmentSchedule {
  if (!(capital > 0) || !Number.isFinite(capital)) {
    throw new RangeError('El capital debe ser mayor a 0');
  }
  if (!Number.isInteger(count) || count < MIN_INSTALLMENTS) {
    throw new RangeError('Una compra a cuotas necesita al menos 2 cuotas');
  }
  if (!(annualRatePct >= 0) || !Number.isFinite(annualRatePct)) {
    throw new RangeError('La tasa no puede ser negativa');
  }
  if (installmentAmount !== undefined && !(installmentAmount > 0)) {
    throw new RangeError('La cuota debe ser mayor a 0');
  }

  // Mismo orden de operaciones que los préstamos (tasa mensual en %, luego / 100): así dan los mismos centavos.
  const monthlyRate = annualRatePct / 12 / 100;
  const payment = installmentAmount ?? levelPayment(capital, monthlyRate, count);

  const rows: InstallmentScheduleRow[] = [];
  let balance = round2(capital);
  let interestCents = 0;
  for (let number = 1; number <= count; number++) {
    const interest = round2(balance * monthlyRate);
    const isLast = number === count;
    // Una cuota que no cubre el interés no amortiza (nunca capital negativo) ni paga más capital del que queda.
    const principal = isLast ? balance : Math.min(balance, Math.max(0, round2(payment - interest)));
    balance = round2(balance - principal);
    interestCents += cents(interest);
    rows.push({
      number,
      payment: round2(principal + interest),
      capital: principal,
      interest,
      balance_after: balance,
    });
  }

  const totalInterest = fromCents(interestCents);
  return {
    rows,
    installment_amount: payment,
    last_amount: rows[count - 1]!.payment,
    total_interest: totalInterest,
    total_payable: round2(capital + totalInterest),
  };
}

/** Tasa efectiva anual en % (con capitalización mensual) de una tasa anual nominal: 24 % nominal ≈ 26.82 % efectiva. */
export function effectiveAnnualRate(annualRatePct: number): number {
  if (!(annualRatePct >= 0) || !Number.isFinite(annualRatePct)) {
    throw new RangeError('La tasa no puede ser negativa');
  }
  return round2((Math.pow(1 + annualRatePct / 100 / 12, 12) - 1) * 100);
}

/** Intereses de un plan a una fecha: los de las cuotas ya facturadas, los que faltan y el total. Sin tasa, todo es 0. */
export function planInterest(
  plan: InstallmentPlanLike,
  today: string,
): { billed: number; pending: number; total: number } {
  if (!hasInterest(plan)) return { billed: 0, pending: 0, total: 0 };
  const { rows, total_interest } = scheduleOf(plan);
  const billedRows = rows.slice(0, billedCount(plan, today));
  const billed = fromCents(billedRows.reduce((sum, row) => sum + cents(row.interest), 0));
  return {
    billed,
    pending: fromCents(cents(total_interest) - cents(billed)),
    total: total_interest,
  };
}

/**
 * Interés de las cuotas de los planes ACTIVOS con intereses que se facturan después de `postedThrough` y hasta
 * `asOf` (ambas incluidas la segunda, no la primera): es el que todavía no está en el saldo de la tarjeta porque
 * aún no se registra. Sirve para saber cuánto se deberá en una fecha futura (calendario, alertas).
 */
export function upcomingInterest(
  plans: InstallmentPlanLike[],
  postedThrough: string,
  asOf: string,
): number {
  if (asOf <= postedThrough) return 0;
  let total = 0;
  for (const plan of plans) {
    if (plan.status !== 'active' || !hasInterest(plan)) continue;
    const { rows } = scheduleOf(plan);
    for (const row of rows) {
      const date = billingDate(plan.first_billing_date, row.number - 1);
      if (date > postedThrough && date <= asOf) total += cents(row.interest);
    }
  }
  return fromCents(total);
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
 *
 * `today` es la fecha para la que se calcula (hoy, o la del próximo pago). Con planes con intereses, el interés de las
 * cuotas que se facturan entre `postedThrough` (hasta cuándo ya está registrado en el saldo; por defecto `today`) y
 * `today` todavía no está en `balance`, y se suma.
 */
export function dueNow(
  balance: number,
  plans: InstallmentPlanLike[],
  today: string,
  postedThrough: string = today,
): number {
  const interest = cents(upcomingInterest(plans, postedThrough, today));
  return Math.max(0, fromCents(cents(balance) + interest - cents(pendingToBill(plans, today))));
}
