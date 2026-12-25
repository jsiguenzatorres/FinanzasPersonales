import { roundMoney } from './money';

/**
 * Impuesto sobre la renta anual de una persona natural domiciliada en El Salvador. Es una estimación para orientarse.
 * Reglas y fuentes: docs/modules/mod-19-fiscal.md. Revisar cada enero.
 */

/** Primer ejercicio con estas reglas comprobadas. */
export const SV_TAX_FIRST_YEAR = 2026;

/** Asalariado «pequeño»: deducción fija sin comprobantes y sin obligación de declarar (art. 29 n.º 7). */
const SMALL_SALARY_LIMIT = 9_100;
const SMALL_SALARY_DEDUCTION = 1_600;
/** Tope anual de gastos médicos, y otro igual de colegiatura (art. 33). */
export const SV_PERSONAL_DEDUCTION_CAP = 800;
/** Desde este salario se declara siempre, aunque la retención sea exacta (art. 38). */
const ALWAYS_FILES_FROM = 60_000;
/** Aguinaldo libre de renta en 2026 (Decreto Legislativo 673 de 2026). */
export const SV_AGUINALDO_EXEMPT = 1_500;

/** Diferencia que se atribuye a redondeos y no a una retención mal hecha. */
const TOLERANCE = 1;

/** Tabla del art. 37, reformada por el Decreto Legislativo 293 de 2025. Los saltos entre tramos son de la ley. */
const BRACKETS = [
  { over: 22_857.14, rate: 0.3, fixed: 3_462.86 },
  { over: 9_142.86, rate: 0.2, fixed: 720 },
  { over: 6_600, rate: 0.1, fixed: 212.12 },
] as const;

export interface SvAnnualTaxInput {
  /** Salarios brutos del año, sin lo exento (aguinaldo hasta el tope, quincena 25). */
  salary: number;
  /** Cotización del trabajador a la AFP: no es renta gravada. */
  afp: number;
  /** Cotización del trabajador al ISSS: se deduce. */
  isss: number;
  /** Honorarios, negocio, alquileres y otras rentas gravadas, antes de gastos. */
  otherIncome: number;
  /** Costos y gastos necesarios para producir `otherIncome`, con comprobante. */
  otherCosts: number;
  medical: number;
  education: number;
  /** Impuesto que ya le retuvieron. */
  withheld: number;
}

/**
 * - `not_required`: no está obligado a declarar.
 * - `refund`: no está obligado, pero le retuvieron de más y puede pedir la devolución.
 * - `short`: salario pequeño con retención corta; la ley lo exime de declarar, conviene consultarlo.
 * - `required`: debe declarar.
 */
export type SvFiling = 'not_required' | 'refund' | 'short' | 'required';

export interface SvAnnualTax {
  /** Todo lo gravado menos la AFP. */
  grossIncome: number;
  fixedDeduction: number;
  isss: number;
  costs: number;
  medical: number;
  education: number;
  /** Sobre esto se aplica la tabla. */
  taxable: number;
  tax: number;
  /** Positivo: falta por pagar. Negativo: le retuvieron de más. */
  balance: number;
  filing: SvFiling;
}

export function svAnnualTaxOn(taxable: number): number {
  const bracket = BRACKETS.find((b) => taxable > b.over);
  return bracket ? roundMoney(bracket.fixed + (taxable - bracket.over) * bracket.rate) : 0;
}

export function estimateSvAnnualTax(input: SvAnnualTaxInput): SvAnnualTax {
  const salary = Math.max(0, input.salary - input.afp);
  const other = Math.max(0, input.otherIncome);
  const onlySalary = other === 0;
  const small = onlySalary && salary <= SMALL_SALARY_LIMIT;

  const fixedDeduction = small ? Math.min(SMALL_SALARY_DEDUCTION, salary) : 0;
  const personal = (spent: number) => (small ? 0 : Math.min(SV_PERSONAL_DEDUCTION_CAP, Math.max(0, spent)));
  const medical = personal(input.medical);
  const education = personal(input.education);
  // Los gastos de una actividad se restan de esa actividad, no del salario.
  const costs = Math.min(other, Math.max(0, input.otherCosts));

  const grossIncome = roundMoney(salary + other);
  const taxable = roundMoney(
    Math.max(0, grossIncome - costs - input.isss - fixedDeduction - medical - education),
  );
  const tax = svAnnualTaxOn(taxable);
  const balance = roundMoney(tax - input.withheld);

  return {
    grossIncome,
    fixedDeduction: roundMoney(fixedDeduction),
    isss: roundMoney(input.isss),
    costs: roundMoney(costs),
    medical: roundMoney(medical),
    education: roundMoney(education),
    taxable,
    tax,
    balance,
    filing: filingOf(),
  };

  function filingOf(): SvFiling {
    // Con otras rentas: declara si pasa de la base exenta o si le retuvieron algo (art. 92 n.º 1 y 4).
    if (!onlySalary) return tax > 0 || input.withheld > 0 ? 'required' : 'not_required';
    if (!small && salary > ALWAYS_FILES_FROM) return 'required';
    if (balance > TOLERANCE) return small ? 'short' : 'required';
    return balance < -TOLERANCE ? 'refund' : 'not_required';
  }
}

/** Último día para declarar: cuatro meses después de terminar el año (art. 48). */
export function svFilingDeadline(year: number): string {
  return `${year + 1}-04-30`;
}

/** El año que toca mirar: hasta el 30 de abril, el que se está declarando; después, el que corre. */
export function svDefaultTaxYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today <= svFilingDeadline(year - 1) && year - 1 >= SV_TAX_FIRST_YEAR ? year - 1 : year;
}
