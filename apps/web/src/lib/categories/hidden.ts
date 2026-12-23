import type { createSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface CategoryOption {
  id: string;
  name: string;
  parent_id: string | null;
}

/**
 * Ids de las categorías del sistema que el usuario ocultó desde Configuración → Categorías de gasto.
 * (Las propias que oculta quedan archivadas, y las consultas de los formularios ya excluyen `archived_at`.)
 * Úsalo con `withoutHidden` en cualquier selector que ofrezca categorías para elegir. No lo uses para mostrar el
 * nombre de la categoría de un movimiento que ya existe: esas se siguen resolviendo aunque estén ocultas.
 */
export async function fetchHiddenCategoryIds(supabase: SupabaseServerClient): Promise<Set<string>> {
  const { data } = await supabase.from('user_hidden_categories').select('category_id');
  return new Set((data ?? []).map((row) => row.category_id));
}

/**
 * Al editar un movimiento o una suscripción, su categoría actual tiene que seguir apareciendo en el selector aunque
 * ya se haya ocultado o archivado; si no, el selector quedaría en blanco y al guardar se borraría la categoría.
 * Si ya está en la lista no hace nada.
 */
export async function includeCurrentCategory(
  supabase: SupabaseServerClient,
  options: CategoryOption[],
  currentId: string | null | undefined,
): Promise<CategoryOption[]> {
  if (!currentId || options.some((option) => option.id === currentId)) return options;
  const { data } = await supabase.from('categories').select('id, name, parent_id').eq('id', currentId).maybeSingle();
  return data ? [...options, data] : options;
}
