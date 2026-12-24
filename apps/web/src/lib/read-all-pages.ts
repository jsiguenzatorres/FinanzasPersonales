/** La API devuelve 1,000 filas como máximo por consulta: sin paginar, los totales saldrían cortos y sin avisar. */
const PAGE_SIZE = 1000;

/** Lee todas las páginas. Un error se lanza: mejor decir que no cargó que mostrar un total incompleto. */
export async function readAllPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await read(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error('No se pudieron leer los movimientos.');
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return rows;
  }
}
