/**
 * Un reporte listo para exportar: lo mismo que se ve en la pantalla (período, filtros, cifras, gráficos y tablas), sin
 * nada de presentación. De aquí salen el PDF y el Excel, así que los dos dicen siempre lo mismo.
 */
export interface Report {
  title: string;
  /** Con qué empieza el nombre del archivo; se le agrega la fecha. */
  fileName: string;
  /** Período o alcance: «Diciembre de 2026 · Propio». */
  subtitle?: string;
  /** Filtros puestos, uno por renglón. */
  filters?: string[];
  kpis?: ReportKpi[];
  charts?: ReportChart[];
  tables: ReportTable[];
  notes?: string[];
}

export type ValueType = 'text' | 'money' | 'count' | 'percent' | 'date';

/** Los porcentajes van en puntos (12.5 = 12.5 %) y las fechas en ISO (2026-12-24). */
export type ReportCell = string | number | null;

export interface ReportKpi {
  label: string;
  value: ReportCell;
  type: ValueType;
  currency?: string;
}

export interface ReportColumn {
  label: string;
  type: ValueType;
}

export interface ReportRow {
  cells: ReportCell[];
  /** Grupo = renglón que resume los que siguen con nivel mayor. */
  kind?: 'group' | 'total';
  level?: number;
  /** Moneda de este renglón, si no es la de la tabla. */
  currency?: string;
}

export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  currency: string;
  /** Detalle largo que solo va en el Excel, en su propia hoja. */
  excelOnly?: boolean;
}

export type ReportChart =
  | {
      kind: 'bars';
      title: string;
      type: 'money' | 'count';
      currency: string;
      color: ChartColor;
      items: { label: string; value: number }[];
    }
  | {
      kind: 'columns';
      title: string;
      type: 'money' | 'count';
      currency: string;
      labels: string[];
      series: { label: string; color: ChartColor; values: number[] }[];
    };

export type ChartColor = 'expense' | 'income' | 'family';
