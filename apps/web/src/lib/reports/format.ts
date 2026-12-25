import type { Report, ReportCell, ValueType } from './types';

/** Colores de la marca para los archivos (los de la app en modo claro: un archivo se imprime sobre blanco). */
export const COLORS = {
  ink: '#2D211B',
  soft: '#70604F',
  brand: '#B65A35',
  paper: '#F7F3EB',
  group: '#F1EADD',
  line: '#DBD3C7',
  negative: '#A4452E',
  expense: '#B65A35',
  income: '#257DE0',
  family: '#6A4CE2',
} as const;

export function money(
  value: number,
  currency: string,
  display: 'symbol' | 'code' = 'symbol',
): string {
  return new Intl.NumberFormat('es-SV', {
    style: 'currency',
    currency,
    currencyDisplay: display,
  }).format(value);
}

/** 2026-12-24 → 24/12/2026, sin pasar por la zona horaria del dispositivo. */
export function shortDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return day ? `${day}/${month}/${year}` : iso;
}

/** El valor como se lee en la pantalla. Vacío = no aplica. */
export function cellText(value: ReportCell, type: ValueType, currency: string): string {
  if (value === null || value === '') return '';
  if (type === 'date') return shortDate(String(value));
  if (typeof value === 'string') return value;
  switch (type) {
    case 'money':
      return money(value, currency);
    case 'percent':
      return `${Math.round(value).toLocaleString('es-SV')} %`;
    default:
      return value.toLocaleString('es-SV');
  }
}

/** Nombre del archivo: sin tildes ni signos, para que ningún celular lo rechace. */
export function reportFileName(
  report: Pick<Report, 'fileName'>,
  extension: 'pdf' | 'xlsx',
  now: Date,
): string {
  const slug = report.fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `novacashtera-${slug || 'reporte'}-${date}.${extension}`;
}

export function generatedAt(now: Date): string {
  return `Generado el ${now.toLocaleDateString('es-SV', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}`;
}
