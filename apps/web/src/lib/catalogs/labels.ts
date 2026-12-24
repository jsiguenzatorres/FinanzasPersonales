import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { CatalogKind } from '@flowfinance/shared/schemas';
import { listCatalogRows } from './queries';

/** Nombre que el usuario le dio a cada elemento de un catálogo (también los archivados), por id. */
export type CatalogLabels = ReadonlyMap<string, string>;

export async function fetchCatalogLabels(
  supabase: SupabaseClient<Database>,
  kind: CatalogKind,
): Promise<CatalogLabels> {
  const rows = await listCatalogRows(supabase, kind);
  return new Map(rows.map((r) => [r.id, r.label]));
}

/**
 * Cómo se muestra el tipo de un registro (meta, activo, deuda…): el nombre que el usuario le puso a su tipo del
 * catálogo; si el registro aún no tiene tipo de catálogo, el nombre de su valor interno; y si tampoco, el valor tal cual.
 */
export function typeLabel(
  labels: CatalogLabels,
  typeId: string | null | undefined,
  value: string,
  fallback: Record<string, string>,
): string {
  return (typeId ? labels.get(typeId) : undefined) ?? fallback[value] ?? value;
}
