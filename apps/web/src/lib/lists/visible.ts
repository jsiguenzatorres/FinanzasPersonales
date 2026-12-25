/** Movimientos que se dibujan de una vez: con miles en pantalla un celular se traba. Los totales y el archivo llevan todo. */
export const LIST_STEP = 200;

/** Cuántos mostrar según la dirección de la página (`?n=400`). */
export function visibleCount(param: string | string[] | undefined): number {
  const n = Number(param);
  return Number.isInteger(n) && n > LIST_STEP ? n : LIST_STEP;
}

/** Los primeros `count`, sin partir un día: si se cortara a la mitad, el total de ese día saldría incompleto. */
export function cutByDate<T>(rows: readonly T[], count: number, dateOf: (row: T) => string): T[] {
  if (rows.length <= count) return [...rows];
  const lastDate = dateOf(rows[count - 1]!);
  let end = count;
  while (end < rows.length && dateOf(rows[end]!) === lastDate) end += 1;
  return rows.slice(0, end);
}
