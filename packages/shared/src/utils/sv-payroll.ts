import { roundMoney } from './money';

/**
 * Cálculo de deducciones de planilla en El Salvador (empleado).
 * Renta: tabla mensual del Decreto Ejecutivo 10 de 2025, vigente desde el 8 de mayo de 2025 (exento hasta $550).
 * AFP: 7.25% de todo el salario. La Ley Integral del Sistema de Pensiones (D. L. 614, arts. 14 y 16) no fija un máximo
 * cotizable; el tope anterior dejó de aplicarse en enero de 2023.
 * IMPORTANTE: revisar cada enero — las tasas y el tope del ISSS pueden cambiar por reforma.
 *
 * Salida en USD.
 *
 * Spec: docs/modules/mod-00-ingresos.md §4.2
 */

const ISSS_RATE = 0.03; // 3% empleado
const ISSS_CAP_MONTHLY_USD = 1_000; // techo mensual cotizable
const AFP_RATE = 0.0725; // 7.25% empleado, sin techo
/**
 * Deducción fija de $1,600 para quien gana hasta $9,100 al año (art. 29 n.º 7 de la ley). La tabla mensual no la trae y
 * el D. E. 10, art. 1-e, manda considerarla al retener. El límite se mide con el salario bruto del mes por doce: ante la
 * duda, retiene de más y no de menos.
 */
const LOW_SALARY_LIMIT_ANNUAL = 9_100;
const LOW_SALARY_DEDUCTION_MONTHLY = 1_600 / 12;

interface IsrBracket {
  min: number;
  max: number; // Infinity para el último
  rate: number;
  fixed: number; // monto fijo a sumar antes del % sobre exceso
}

/**
 * Tabla ISR mensual para personas naturales asalariadas (USD).
 * Fuente: art. 37 de la Ley de Impuesto sobre la Renta, reformado por el Decreto Legislativo 293 de 2025.
 */
const ISR_BRACKETS_MONTHLY: IsrBracket[] = [
  { min: 0, max: 550, rate: 0, fixed: 0 },
  { min: 550.01, max: 895.24, rate: 0.1, fixed: 17.67 },
  { min: 895.25, max: 2_038.1, rate: 0.2, fixed: 60.0 },
  { min: 2_038.11, max: Infinity, rate: 0.3, fixed: 288.57 },
];

export interface SvPayrollResult {
  isss: number;
  afp: number;
  isr: number;
  taxableBase: number;
  totalDeductions: number;
  netAmount: number;
}

/** ISSS y AFP que paga el trabajador por lo ganado en un mes. */
export function svSocialContributions(grossMonthly: number): { isss: number; afp: number } {
  return {
    isss: roundMoney(Math.min(grossMonthly, ISSS_CAP_MONTHLY_USD) * ISSS_RATE),
    afp: roundMoney(grossMonthly * AFP_RATE),
  };
}

export function calculateSvPayrollDeductions(grossMonthly: number): SvPayrollResult {
  const { isss, afp } = svSocialContributions(grossMonthly);

  // ISR sobre (salario - ISSS - AFP)
  const taxableBase = roundMoney(grossMonthly - isss - afp);
  const deduction =
    grossMonthly * 12 <= LOW_SALARY_LIMIT_ANNUAL ? LOW_SALARY_DEDUCTION_MONTHLY : 0;
  const isr = calculateIsr(roundMoney(taxableBase - deduction));

  const totalDeductions = roundMoney(isss + afp + isr);
  const netAmount = roundMoney(grossMonthly - totalDeductions);

  return { isss, afp, isr, taxableBase, totalDeductions, netAmount };
}

function calculateIsr(taxableBase: number): number {
  if (taxableBase <= 0) return 0;
  const bracket = ISR_BRACKETS_MONTHLY.find(
    (b) => taxableBase >= b.min && taxableBase <= b.max,
  );
  if (!bracket || bracket.rate === 0) return 0;

  const lowerBound = bracket.min - 0.01; // umbral inferior real
  const excess = taxableBase - lowerBound;
  return roundMoney(bracket.fixed + excess * bracket.rate);
}
