/**
 * Períodos de calendario para agrupar y comparar movimientos: día, semana, mes, bimestre, trimestre, cuatrimestre,
 * semestre y año. Todo trabaja con fechas ISO (`AAAA-MM-DD`) sin hora, así que no depende de la zona horaria.
 *
 * Convenciones: la semana empieza el lunes; los períodos de varios meses son los del calendario (el primer bimestre
 * es enero–febrero, el primer cuatrimestre enero–abril). Un período se identifica por su primer día.
 */

export const TIME_GRAINS = [
  'day',
  'week',
  'month',
  'bimester',
  'quarter',
  'fourmonth',
  'semester',
  'year',
] as const;
export type TimeGrain = (typeof TIME_GRAINS)[number];

export const TIME_GRAIN_LABELS: Record<TimeGrain, string> = {
  day: 'Día',
  week: 'Semana',
  month: 'Mes',
  bimester: 'Bimestre',
  quarter: 'Trimestre',
  fourmonth: 'Cuatrimestre',
  semester: 'Semestre',
  year: 'Año',
};

/** Meses que dura cada período que se mide en meses. */
const MONTHS: Partial<Record<TimeGrain, number>> = {
  month: 1,
  bimester: 2,
  quarter: 3,
  fourmonth: 4,
  semester: 6,
  year: 12,
};

const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
const MONTH_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export interface DateRange {
  from: string;
  /** Último día, incluido. */
  to: string;
}

/** Lo que el usuario está viendo: un período de calendario o un rango a su medida. */
export interface PeriodSelection extends DateRange {
  unit: TimeGrain | 'custom';
}

const DAY_MS = 86_400_000;

function parse(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Una fecha ISO que existe en el calendario (`2026-02-30` no). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parse(value);
  return !Number.isNaN(date.getTime()) && format(date) === value;
}

export function addDays(iso: string, days: number): string {
  return format(new Date(parse(iso).getTime() + days * DAY_MS));
}

/** Días entre dos fechas (`to − from`); 0 si son la misma. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / DAY_MS);
}

/** Primer día del período que contiene la fecha. */
export function periodStart(iso: string, grain: TimeGrain): string {
  if (grain === 'day') return iso;
  const date = parse(iso);
  if (grain === 'week') return addDays(iso, -((date.getUTCDay() + 6) % 7));
  const size = MONTHS[grain]!;
  const month = Math.floor(date.getUTCMonth() / size) * size;
  return format(new Date(Date.UTC(date.getUTCFullYear(), month, 1)));
}

/** Primer día del período que está `count` períodos después (o antes, si es negativo). */
export function shiftPeriod(start: string, grain: TimeGrain, count: number): string {
  if (grain === 'day') return addDays(start, count);
  if (grain === 'week') return addDays(start, count * 7);
  const date = parse(start);
  return format(
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count * MONTHS[grain]!, 1)),
  );
}

/** Último día del período que contiene la fecha. */
export function periodEnd(iso: string, grain: TimeGrain): string {
  return addDays(shiftPeriod(periodStart(iso, grain), grain, 1), -1);
}

/** El período de calendario que contiene la fecha, listo para mostrar. */
export function periodOf(iso: string, unit: TimeGrain): PeriodSelection {
  return { unit, from: periodStart(iso, unit), to: periodEnd(iso, unit) };
}

/** El período anterior o siguiente. Un rango a la medida se corre su propia duración. */
export function movePeriod(period: PeriodSelection, count: number): PeriodSelection {
  if (period.unit !== 'custom') {
    return periodOf(shiftPeriod(period.from, period.unit, count), period.unit);
  }
  const length = daysBetween(period.from, period.to) + 1;
  return {
    unit: 'custom',
    from: addDays(period.from, count * length),
    to: addDays(period.to, count * length),
  };
}

/** Los primeros días de todos los períodos que tocan el rango, en orden. */
export function enumeratePeriods(range: DateRange, grain: TimeGrain): string[] {
  const starts: string[] = [];
  if (range.from > range.to) return starts;
  for (
    let start = periodStart(range.from, grain);
    start <= range.to;
    start = shiftPeriod(start, grain, 1)
  ) {
    starts.push(start);
  }
  return starts;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Nombre corto del período, para ejes y columnas: «dic 26», «21–27 dic», «T4 26». */
export function periodShortLabel(start: string, grain: TimeGrain): string {
  const date = parse(start);
  const month = date.getUTCMonth();
  const year = String(date.getUTCFullYear());
  const yy = year.slice(2);
  switch (grain) {
    case 'day':
      return `${date.getUTCDate()} ${MONTH_SHORT[month]}`;
    case 'week': {
      const end = parse(addDays(start, 6));
      return end.getUTCMonth() === month
        ? `${date.getUTCDate()}–${end.getUTCDate()} ${MONTH_SHORT[month]}`
        : `${date.getUTCDate()} ${MONTH_SHORT[month]}–${end.getUTCDate()} ${MONTH_SHORT[end.getUTCMonth()]}`;
    }
    case 'month':
      return `${MONTH_SHORT[month]} ${yy}`;
    case 'bimester':
      return `${MONTH_SHORT[month]}–${MONTH_SHORT[month + 1]} ${yy}`;
    case 'quarter':
      return `T${month / 3 + 1} ${yy}`;
    case 'fourmonth':
      return `C${month / 4 + 1} ${yy}`;
    case 'semester':
      return `S${month / 6 + 1} ${yy}`;
    case 'year':
      return year;
  }
}

/** Nombre completo del período: «Diciembre 2026», «4.º trimestre 2026 (oct–dic)». */
export function periodLongLabel(start: string, grain: TimeGrain): string {
  const date = parse(start);
  const day = date.getUTCDate();
  const month = date.getUTCMonth();
  const year = date.getUTCFullYear();
  const nth = (size: number, name: string) =>
    `${month / size + 1}.º ${name} ${year} (${MONTH_SHORT[month]}–${MONTH_SHORT[month + size - 1]})`;
  switch (grain) {
    case 'day':
      return `${day} de ${MONTH_LONG[month]} de ${year}`;
    case 'week': {
      const end = parse(addDays(start, 6));
      const from = `${day} ${MONTH_SHORT[month]}`;
      return `Semana del ${from} al ${end.getUTCDate()} ${MONTH_SHORT[end.getUTCMonth()]} ${end.getUTCFullYear()}`;
    }
    case 'month':
      return `${capitalize(MONTH_LONG[month]!)} ${year}`;
    case 'bimester':
      return `${capitalize(MONTH_LONG[month]!)}–${MONTH_LONG[month + 1]} ${year}`;
    case 'quarter':
      return nth(3, 'trimestre');
    case 'fourmonth':
      return nth(4, 'cuatrimestre');
    case 'semester':
      return nth(6, 'semestre');
    case 'year':
      return `Año ${year}`;
  }
}

/** Nombre de lo que se está viendo, sea un período de calendario o un rango a la medida. */
export function selectionLabel(period: PeriodSelection): string {
  if (period.unit !== 'custom') return periodLongLabel(period.from, period.unit);
  const day = (iso: string) => `${periodShortLabel(iso, 'day')} ${iso.slice(0, 4)}`;
  return `${day(period.from)} – ${day(period.to)}`;
}

/**
 * En qué partes conviene dividir lo que se está viendo cuando el usuario no elige: un año por meses, un mes por
 * semanas, una semana por días. Los rangos a la medida se deciden por su duración.
 */
export function defaultGrain(period: PeriodSelection): TimeGrain {
  switch (period.unit) {
    case 'day':
    case 'week':
      return 'day';
    case 'month':
    case 'bimester':
      return 'week';
    case 'quarter':
    case 'fourmonth':
    case 'semester':
    case 'year':
      return 'month';
    case 'custom': {
      const days = daysBetween(period.from, period.to) + 1;
      if (days <= 14) return 'day';
      if (days <= 92) return 'week';
      if (days <= 731) return 'month';
      return 'year';
    }
  }
}

/** Divisiones que tienen sentido para lo que se está viendo: que quepa más de una y que no sean cientos. */
export function availableGrains(period: PeriodSelection): TimeGrain[] {
  const days = daysBetween(period.from, period.to) + 1;
  const approx: Record<TimeGrain, number> = {
    day: 1,
    week: 7,
    month: 28,
    bimester: 59,
    quarter: 90,
    fourmonth: 120,
    semester: 181,
    year: 365,
  };
  const grains = TIME_GRAINS.filter((g) => approx[g] < days && days / approx[g] <= 100);
  return grains.length > 0 ? grains : ['day'];
}

/**
 * Contra qué se compara lo que se está viendo: el período anterior. Si el período todavía está en curso, se comparan
 * los mismos días transcurridos de cada uno (del 1 al 24 de diciembre contra el 1 al 24 de noviembre): comparar un mes
 * a medias contra uno completo siempre diría que se gastó menos.
 */
export function comparisonRanges(
  period: PeriodSelection,
  today: string,
): { current: DateRange; previous: DateRange; partial: boolean } {
  const before = movePeriod(period, -1);
  const partial = today >= period.from && today < period.to;
  if (!partial) {
    return {
      current: { from: period.from, to: period.to },
      previous: { from: before.from, to: before.to },
      partial,
    };
  }
  const elapsed = daysBetween(period.from, today);
  const previousTo = addDays(before.from, elapsed);
  return {
    current: { from: period.from, to: today },
    previous: { from: before.from, to: previousTo < before.to ? previousTo : before.to },
    partial,
  };
}
