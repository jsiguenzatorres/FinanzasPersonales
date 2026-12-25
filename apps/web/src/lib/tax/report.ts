import { formatMoney, svFilingDeadline } from '@flowfinance/shared/utils';
import type { Report, ReportRow } from '@/lib/reports/types';
import type { TaxEstimate } from './annual';

export const TAX_DISCLAIMER =
  'Es una estimación con lo que registraste, para orientarte. No es asesoría fiscal ni sustituye tu declaración: antes de presentarla, compárala con tus constancias de retención.';

export interface TaxLine {
  label: string;
  amount: number;
  help?: string;
}

/** De los ingresos a la renta imponible, en el orden de la ley. Solo los renglones que suman o restan algo. */
export function taxLines(e: TaxEstimate): TaxLine[] {
  const minus = (label: string, amount: number, help: string): TaxLine[] =>
    amount > 0 ? [{ label, amount: -amount, help }] : [];
  return [
    { label: 'Ingresos del año', amount: e.income },
    ...minus('Ingresos exentos', e.exempt, 'Aguinaldo hasta $1,500 y quincena 25'),
    ...minus('AFP', e.afp, 'Lo que cotizaste tú'),
    ...minus('ISSS', e.isss, 'Lo que cotizaste tú'),
    ...minus('Deducción fija', e.fixedDeduction, 'Por salarios de hasta $9,100 al año, sin comprobantes'),
    ...minus('Gastos de tu actividad', e.costs, 'Con comprobante'),
    ...minus('Gastos médicos', e.medical, 'Hasta $800 al año'),
    ...minus('Colegiatura', e.education, 'Hasta $800 al año'),
  ];
}

export function outcomeOf(balance: number): { label: string; amount: number; tone: 'pay' | 'refund' | 'even' } {
  if (balance > 1) return { label: 'Te faltaría pagar', amount: balance, tone: 'pay' };
  if (balance < -1) return { label: 'Te devolverían', amount: -balance, tone: 'refund' };
  return { label: 'Estarías al día', amount: 0, tone: 'even' };
}

export function filingText(e: TaxEstimate, year: number): string {
  const [y, m, d] = svFilingDeadline(year).split('-').map(Number) as [number, number, number];
  const deadline = new Intl.DateTimeFormat('es-SV', { dateStyle: 'long', timeZone: 'UTC' }).format(
    Date.UTC(y, m - 1, d),
  );
  switch (e.filing) {
    case 'required':
      return `Te toca declarar, a más tardar el ${deadline}.`;
    case 'refund':
      return `No parece que estés obligado a declarar, pero para pedir la devolución tendrías que hacerlo. El plazo normal es hasta el ${deadline}.`;
    case 'short':
      return 'Con salarios de hasta $9,100 al año la ley no te obliga a declarar, pero lo retenido parece menos que el impuesto. Consúltalo con tu patrono o con Hacienda.';
    default:
      return 'No parece que estés obligado a declarar.';
  }
}

export function taxReport(e: TaxEstimate, year: number, included: readonly string[]): Report {
  const outcome = outcomeOf(e.balance);
  const row = (label: string, amount: number): ReportRow => ({ cells: [label, amount] });
  return {
    title: 'Estimación de renta',
    fileName: `renta-${year}`,
    subtitle: `Año ${year} · El Salvador`,
    filters: [`Ingresos contados: ${included.join(', ') || 'ninguno'}`],
    kpis: [
      { label: 'Impuesto del año', value: e.tax, type: 'money', currency: 'USD' },
      { label: 'Ya retenido', value: e.withheld, type: 'money', currency: 'USD' },
      { label: outcome.label, value: outcome.amount, type: 'money', currency: 'USD' },
    ],
    tables: [
      {
        title: 'Cómo se calcula',
        currency: 'USD',
        columns: [
          { label: 'Concepto', type: 'text' },
          { label: 'Monto', type: 'money' },
        ],
        rows: [
          ...taxLines(e).map((line) => row(line.help ? `${line.label} (${line.help})` : line.label, line.amount)),
          { kind: 'total', cells: ['Renta imponible', e.taxable] },
        ],
      },
    ],
    notes: [filingText(e, year), TAX_DISCLAIMER],
  };
}

export const money = (amount: number) => formatMoney(amount);
