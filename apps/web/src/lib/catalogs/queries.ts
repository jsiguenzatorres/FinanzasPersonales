import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { CatalogKind, CatalogOption } from '@flowfinance/shared/schemas';
import { selectableOptions, type CatalogRow } from './rules';

type Client = SupabaseClient<Database>;

const COLUMNS = 'id, label, code, behavior, archived_at';

/**
 * Todos los elementos de un catálogo del usuario (también los archivados), en su orden. RLS limita a los propios.
 * Si el usuario no tiene ninguno —su siembra falló al registrarse, por ejemplo— se vuelve a sembrar una vez
 * (`ensure_my_catalogs`, que solo actúa cuando no hay catálogos) y se lee de nuevo.
 */
export async function listCatalogRows(supabase: Client, kind: CatalogKind): Promise<CatalogRow[]> {
  const read = () =>
    supabase
      .from('catalog_items')
      .select(COLUMNS)
      .eq('kind', kind)
      .order('sort_order')
      .order('label');

  const first = await read();
  if ((first.data ?? []).length > 0 || first.error) return first.data ?? [];

  await supabase.rpc('ensure_my_catalogs');
  const second = await read();
  return second.data ?? [];
}

/** Opciones para un selector: activos más el que ya tiene el registro que se edita (aunque esté archivado). */
export async function fetchCatalogOptions(
  supabase: Client,
  kind: CatalogKind,
  currentId?: string | null,
): Promise<CatalogOption[]> {
  return selectableOptions(await listCatalogRows(supabase, kind), currentId);
}

export interface ResolvedCatalogItem {
  id: string;
  label: string;
  behavior: string | null;
}

/**
 * Varios elementos por id (casillas de selección múltiple), en el orden del catálogo. Devuelve `null` si alguno no es
 * del tipo pedido, no es del usuario (RLS), está oculto o no existe: un envío así no viene de la pantalla. Los ids
 * repetidos cuentan una sola vez.
 */
export async function resolveCatalogItems(
  supabase: Client,
  kind: CatalogKind,
  ids: string[],
): Promise<ResolvedCatalogItem[] | null> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const { data } = await supabase
    .from('catalog_items')
    .select('id, label, behavior, archived_at')
    .eq('kind', kind)
    .in('id', unique)
    .order('sort_order')
    .order('label');
  const rows = data ?? [];
  if (rows.length !== unique.length || rows.some((r) => r.archived_at)) return null;
  return rows.map((r) => ({ id: r.id, label: r.label, behavior: r.behavior }));
}

/**
 * Un elemento por id, solo si es del tipo pedido y del usuario (RLS). Sirve para validar lo que llega de un
 * formulario. Un elemento oculto no se acepta para registros nuevos; al editar se acepta el que el registro ya
 * tenía (`currentId`), para poder guardar otros cambios sin obligar a cambiar de banco o de tipo.
 */
export async function resolveCatalogItem(
  supabase: Client,
  kind: CatalogKind,
  id: string,
  currentId?: string | null,
): Promise<ResolvedCatalogItem | null> {
  const { data } = await supabase
    .from('catalog_items')
    .select('id, label, behavior, archived_at')
    .eq('id', id)
    .eq('kind', kind)
    .maybeSingle();
  if (!data) return null;
  if (data.archived_at && data.id !== currentId) return null;
  return { id: data.id, label: data.label, behavior: data.behavior };
}
