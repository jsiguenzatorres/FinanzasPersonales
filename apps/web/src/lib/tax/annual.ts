import type { Deduction } from '@flowfinance/shared/schemas';
import {
  SV_AGUINALDO_EXEMPT,
  estimateSvAnnualTax,
  roundMoney,
  sumMoney,
  svSocialContributions,
  type SvAnnualTax,
} from '@flowfinance/shared/utils';

/** Estimación de la renta anual con lo ya registrado. Reglas: docs/modules/mod-19-fiscal.md. */

export interface TaxIncomeRow {
  gross_amount: number;
  net_amount: number;
  currency: string;
  income_date: string;
  type: string;
  income_type_id: string | null;
  source_name: string;
  /** ISSS, AFP y renta tal como se registraron; sin detalle se estiman. */
  deductions?: readonly Deduction[];
}

export interface TaxExpenseRow {
  id: string;
  kind: string;
  amount: number;
  currency: string;
  category_id: string | null;
  transaction_date: string;
  merchant_name: string | null;
  description: string | null;
  receipt_url: string | null;
  /** El usuario lo marcó como gasto de su actividad. */
  is_tax_deductible: boolean;
}

export interface IncomeGroup {
  key: string;
  label: string;
  isSalary: boolean;
  gross: number;
  /** Aguinaldo hasta el tope y quincena 25, reconocidos por el nombre del ingreso. */
  exempt: number;
  isss: number;
  afp: number;
  withheld: number;
  /** Si se cuenta al abrir la pantalla; el usuario lo puede cambiar. */
  taxable: boolean;
  /** Hay salarios sin ningún descuento: quizá se anotó el neto en lugar del bruto. */
  missingDeductions: boolean;
}

/** Tipos que normalmente pagan renta. El resto (abonos de préstamos, intereses, eventuales) depende del caso. */
const TAXABLE_TYPES = new Set(['salary', 'freelance', 'business', 'rental']);

const CENTS = 0.05;

/** Agrupa los ingresos en dólares por tipo y separa lo exento, las cotizaciones y lo retenido. */
export function groupIncome(
  rows: readonly TaxIncomeRow[],
  labelOf: (row: TaxIncomeRow) => string,
): IncomeGroup[] {
  const groups = new Map<string, TaxIncomeRow[]>();
  for (const row of rows) {
    if (row.currency !== 'USD') continue;
    const key = `${row.type}:${row.income_type_id ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups]
    .map(([key, own]) => {
      const { type } = own[0]!;
      const isSalary = type === 'salary';
      const gross = sumMoney(own.map((r) => r.gross_amount));
      return {
        key,
        label: labelOf(own[0]!),
        isSalary,
        gross,
        taxable: TAXABLE_TYPES.has(type),
        ...(isSalary
          ? salaryParts(own)
          : {
              exempt: 0,
              isss: 0,
              afp: 0,
              withheld: sumMoney(own.map((r) => r.gross_amount - r.net_amount)),
              missingDeductions: false,
            }),
      };
    })
    .sort((a, b) => Number(b.isSalary) - Number(a.isSalary) || b.gross - a.gross);
}

function salaryParts(rows: readonly TaxIncomeRow[]) {
  const isAguinaldo = (r: TaxIncomeRow) => /aguinaldo/i.test(r.source_name);
  const isQuincena25 = (r: TaxIncomeRow) => /quincena\s*(n[.º°o]*\s*)?25/i.test(r.source_name);
  const total = (own: readonly TaxIncomeRow[]) => sumMoney(own.map((r) => r.gross_amount));

  const extra = rows.filter((r) => isAguinaldo(r) || isQuincena25(r));
  const exempt =
    Math.min(SV_AGUINALDO_EXEMPT, total(rows.filter((r) => isAguinaldo(r) && !isQuincena25(r)))) +
    total(rows.filter(isQuincena25));

  const detailed = (r: TaxIncomeRow) => (r.deductions?.length ?? 0) > 0;
  const known = (own: readonly TaxIncomeRow[], type: Deduction['type']) =>
    sumMoney(own.flatMap((r) => (r.deductions ?? []).filter((d) => d.type === type).map((d) => d.amount)));

  // Lo que trae su detalle se usa tal cual. En lo demás, el ISSS y la AFP se calculan por mes, porque el tope del ISSS es
  // mensuales, y el resto de lo descontado se toma como renta.
  const months = new Map<string, TaxIncomeRow[]>();
  for (const row of rows) {
    if (extra.includes(row)) continue;
    const month = row.income_date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), row]);
  }
  const parts = {
    isss: known(rows, 'isss'),
    afp: known(rows, 'afp'),
    withheld:
      known(rows, 'isr') + sumMoney(extra.filter((r) => !detailed(r)).map((r) => r.gross_amount - r.net_amount)),
  };
  let missingDeductions = false;
  for (const own of months.values()) {
    const loose = own.filter((r) => !detailed(r));
    if (loose.length === 0) continue;
    const deducted = sumMoney(loose.map((r) => r.gross_amount - r.net_amount));
    if (deducted < CENTS) {
      missingDeductions = true;
      continue;
    }
    const month = svSocialContributions(total(own));
    const isss = Math.max(0, month.isss - known(own, 'isss'));
    const afp = Math.max(0, month.afp - known(own, 'afp'));
    parts.isss += isss;
    parts.afp += afp;
    const rest = roundMoney(deducted - isss - afp);
    if (rest > CENTS) parts.withheld += rest;
  }
  return {
    exempt: roundMoney(exempt),
    isss: roundMoney(parts.isss),
    afp: roundMoney(parts.afp),
    withheld: roundMoney(parts.withheld),
    missingDeductions,
  };
}

/** Categorías del sistema que la ley deja deducir. Se comparan por su nombre original aunque el usuario las renombre. */
const MEDICAL = new Set(['Médico / Consultas', 'Farmacia / Medicinas', 'Dentista / Oftalmólogo']);
const EDUCATION = new Set(['Colegiatura / Universidad']);

/** En qué renglón de la estimación se resta un gasto. */
export type DeductionKind = 'costs' | 'medical' | 'education';

export interface DeductibleExpense {
  id: string;
  date: string;
  label: string;
  kind: DeductionKind;
  /** Lo propio, sin lo prestado a otra persona. Un reembolso va en negativo. */
  amount: number;
  hasReceipt: boolean;
}

/** Los gastos en dólares que la ley deja restar. Lo marcado como de la actividad no se cuenta también como personal. */
export function deductibleExpenses(
  rows: readonly TaxExpenseRow[],
  categories: readonly { id: string; name: string }[],
  lent: ReadonlyMap<string, number>,
  withFile: ReadonlySet<string>,
): DeductibleExpense[] {
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  return rows.flatMap((r) => {
    const name = nameOf.get(r.category_id ?? '') ?? '';
    const kind = r.is_tax_deductible ? 'costs' : MEDICAL.has(name) ? 'medical' : EDUCATION.has(name) ? 'education' : null;
    if (!kind || r.currency !== 'USD') return [];
    const amount = r.kind === 'refund' ? -r.amount : Math.max(0, roundMoney(r.amount - (lent.get(r.id) ?? 0)));
    if (amount === 0) return [];
    const label = r.merchant_name || r.description || name || 'Gasto';
    return [{ id: r.id, date: r.transaction_date, label, kind, amount, hasReceipt: !!r.receipt_url || withFile.has(r.id) }];
  });
}

export function deductionTotals(expenses: readonly DeductibleExpense[]): Record<DeductionKind, number> {
  const total = (kind: DeductionKind) =>
    Math.max(0, sumMoney(expenses.filter((e) => e.kind === kind).map((e) => e.amount)));
  return { costs: total('costs'), medical: total('medical'), education: total('education') };
}

/** Lo que el usuario puede corregir en la pantalla. */
export interface TaxFields {
  exempt: number;
  costs: number;
  medical: number;
  education: number;
  withheld: number;
}

/** Lo exento y lo retenido según los registros, contando solo los tipos marcados. */
export function defaultsFor(groups: readonly IncomeGroup[]): Pick<TaxFields, 'exempt' | 'withheld'> {
  return {
    exempt: sumMoney(groups.map((g) => g.exempt)),
    withheld: sumMoney(groups.map((g) => g.withheld)),
  };
}

export interface TaxEstimate extends SvAnnualTax {
  income: number;
  exempt: number;
  afp: number;
  withheld: number;
}

/** Aplica la ley a los tipos marcados. */
export function estimateFrom(groups: readonly IncomeGroup[], fields: TaxFields): TaxEstimate {
  const salaries = groups.filter((g) => g.isSalary);
  const salary = sumMoney(salaries.map((g) => g.gross));
  const exempt = Math.min(salary, Math.max(0, fields.exempt));
  const afp = sumMoney(salaries.map((g) => g.afp));
  const withheld = Math.max(0, fields.withheld);
  return {
    ...estimateSvAnnualTax({
      salary: salary - exempt,
      afp,
      isss: sumMoney(salaries.map((g) => g.isss)),
      otherIncome: sumMoney(groups.filter((g) => !g.isSalary).map((g) => g.gross)),
      otherCosts: fields.costs,
      medical: fields.medical,
      education: fields.education,
      withheld,
    }),
    income: sumMoney(groups.map((g) => g.gross)),
    exempt: roundMoney(exempt),
    afp,
    withheld: roundMoney(withheld),
  };
}
