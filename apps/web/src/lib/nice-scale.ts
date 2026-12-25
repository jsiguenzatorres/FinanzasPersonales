/** Divisiones redondas para el eje, tres como máximo: 0 · 200 · 400 · 600. */
export function niceScale(max: number, integers = false): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  if (integers) step = Math.max(1, Math.ceil(step));
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
