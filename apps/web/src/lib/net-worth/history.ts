export interface HistoryPoint {
  date: string;
  assets: number;
  liabilities: number;
  net: number;
}

interface SnapshotRow {
  snapshot_date: string;
  total_assets: number;
  total_liabilities: number;
  net_worth: number | null;
  currency: string;
}

/** Los guardados del último año en la moneda actual, del más antiguo al más reciente. */
export function historyPoints(rows: readonly SnapshotRow[], today: string, currency: string): HistoryPoint[] {
  const since = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return rows
    .filter((row) => row.currency === currency && row.snapshot_date >= since && row.snapshot_date <= today)
    .map((row) => ({
      date: row.snapshot_date,
      assets: row.total_assets,
      liabilities: row.total_liabilities,
      net: row.net_worth ?? row.total_assets - row.total_liabilities,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function niceStep(raw: number): number {
  const base = 10 ** Math.floor(Math.log10(raw));
  const factor = raw / base;
  return base * (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10);
}

/** Marcas del eje vertical: redondas, que cubren todos los valores, también los negativos. */
export function historyTicks(values: readonly number[]): number[] {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = niceStep((high - low) / 3 || Math.abs(high) / 10 || 100);
  const first = Math.floor(low / step);
  const last = Math.max(Math.ceil(high / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => Math.round((first + i) * step * 100) / 100);
}

/** Posición horizontal de 0 a 100 según la fecha: las semanas sin guardado se notan como espacio. */
export function historyOffsets(points: readonly HistoryPoint[]): number[] {
  const times = points.map((p) => Date.parse(p.date));
  const start = times[0] ?? 0;
  const span = (times[times.length - 1] ?? 0) - start;
  return times.map((time) => (span ? ((time - start) / span) * 100 : 50));
}
