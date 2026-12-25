/** La API devuelve 1,000 filas como máximo por consulta: sin paginar, los totales saldrían cortos y sin avisar. */
const PAGE_SIZE = 1000;
/** Páginas que se piden a la vez cuando hay más de una: con miles de movimientos, de una en una tarda varios segundos. */
const PARALLEL = 4;

/**
 * Lee todas las páginas, en orden. La consulta debe tener un orden único (terminar en `id`). Un error se lanza: mejor
 * decir que no cargó que mostrar un total incompleto.
 */
export async function readAllPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const page = async (index: number): Promise<T[]> => {
    const from = index * PAGE_SIZE;
    const { data, error } = await read(from, from + PAGE_SIZE - 1);
    if (error) throw new Error('No se pudieron leer los movimientos.');
    return data ?? [];
  };

  const pages = [await page(0)];
  while (pages.at(-1)!.length >= PAGE_SIZE) {
    const next = pages.length;
    pages.push(...(await Promise.all(Array.from({ length: PARALLEL }, (_, i) => page(next + i)))));
  }
  return pages.flat();
}
