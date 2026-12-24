import type { createSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Nombre propio del usuario por id de categoría del sistema (`user_category_overrides`). */
export type CategoryNameOverrides = ReadonlyMap<string, string>;

/**
 * Cambia el nombre de las categorías del sistema que el usuario renombró para él (las propias se renombran en su
 * propia fila y ya llegan con su nombre). Devuelve la misma lista si no hay nada que cambiar.
 */
export function applyCategoryNames<T extends { id: string; name: string }>(
  rows: T[],
  overrides: CategoryNameOverrides,
): T[] {
  if (overrides.size === 0) return rows;
  return rows.map((row) => {
    const own = overrides.get(row.id);
    return own === undefined ? row : { ...row, name: own };
  });
}

/**
 * Los nombres que el usuario le puso a las categorías del sistema. La RLS (`uco_owner`) deja ver solo los suyos.
 * Úsalo siempre que se MUESTRE el nombre de una categoría (selectores, listas, detalle, mensajes): el nombre de la
 * fila `categories` es el original y es el mismo para todos.
 */
export async function fetchCategoryNameOverrides(
  supabase: SupabaseServerClient,
): Promise<Map<string, string>> {
  const { data } = await supabase.from('user_category_overrides').select('category_id, name');
  return new Map((data ?? []).map((row) => [row.category_id, row.name]));
}

/** Atajo para una sola lista: lee los nombres propios y se los aplica. */
export async function withCategoryNames<T extends { id: string; name: string }>(
  supabase: SupabaseServerClient,
  rows: T[],
): Promise<T[]> {
  if (rows.length === 0) return rows;
  return applyCategoryNames(rows, await fetchCategoryNameOverrides(supabase));
}
