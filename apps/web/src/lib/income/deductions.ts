import { deductionSchema, type Deduction } from '@flowfinance/shared/schemas';
import { roundMoney, sumMoney } from '@flowfinance/shared/utils';

/** Descuentos de ley de un salario en El Salvador, en el orden de la boleta de pago. */
export const SALARY_DEDUCTIONS = [
  { type: 'isss', label: 'ISSS' },
  { type: 'afp', label: 'AFP' },
  { type: 'isr', label: 'Renta' },
] as const;
export type SalaryDeduction = (typeof SALARY_DEDUCTIONS)[number]['type'];

/** Lo escrito en cada campo; vacío si no se sabe. */
export type SalaryDeductionFields = Record<SalaryDeduction, string>;
export const NO_DEDUCTIONS: SalaryDeductionFields = { isss: '', afp: '', isr: '' };

const CENT = 0.005;

/** Lo descontado que no es ISSS, AFP ni renta: un préstamo, una cooperativa. Negativo si los tres suman de más. */
export function otherDeductions(gross: number, net: number, fields: SalaryDeductionFields): number {
  return roundMoney(gross - net - sumMoney(SALARY_DEDUCTIONS.map((d) => Number(fields[d.type]) || 0)));
}

/** El detalle que se guarda. Sin ningún campo escrito no hay detalle: no se inventa. */
export function buildDeductions(
  gross: number,
  net: number,
  fields: SalaryDeductionFields,
): { ok: true; deductions?: Deduction[] } | { ok: false; error: string } {
  const known = SALARY_DEDUCTIONS.filter((d) => fields[d.type].trim() !== '');
  if (known.length === 0) return { ok: true };
  const deductions: Deduction[] = known.map((d) => ({
    name: d.label,
    type: d.type,
    amount: roundMoney(Number(fields[d.type])),
  }));
  if (deductions.some((d) => !(d.amount >= 0))) return { ok: false, error: 'Revisa los descuentos: hay un monto inválido.' };
  const other = otherDeductions(gross, net, fields);
  if (other < -CENT) {
    return { ok: false, error: 'El ISSS, la AFP y la renta suman más que la diferencia entre el bruto y el neto.' };
  }
  if (other > CENT) deductions.push({ name: 'Otros descuentos', type: 'other', amount: other });
  return { ok: true, deductions };
}

/**
 * El detalle guardado en un ingreso. Los salarios anteriores al 2026-12-25 tienen un solo monto de tipo «other»: no
 * traen detalle y se tratan como si no lo hubiera.
 */
export function readDeductions(stored: unknown): Deduction[] {
  const parsed = deductionSchema.array().safeParse(stored);
  return parsed.success && parsed.data.some((d) => d.type !== 'other') ? parsed.data : [];
}

export function deductionFields(stored: unknown): SalaryDeductionFields {
  const fields = { ...NO_DEDUCTIONS };
  for (const { type, amount } of readDeductions(stored)) if (type !== 'other') fields[type] = String(amount);
  return fields;
}
