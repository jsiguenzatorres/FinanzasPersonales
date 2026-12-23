import type { CatalogOption } from '@flowfinance/shared/schemas';

/**
 * Reglas puras de los catálogos editables (sin base de datos, para poder probarlas).
 */

/** Nombre comparable: sin espacios de más, sin mayúsculas y sin acentos («Crédito» = «credito»). */
export function normalizeLabel(label: string): string {
  return label.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export interface LabelRef {
  id: string;
  label: string;
  archived_at?: string | null;
}

/**
 * ¿Ya hay otro elemento activo con ese nombre? Los archivados no cuentan (se puede reutilizar su nombre) y el
 * propio elemento tampoco (renombrar «Banco» a «banco» no es un duplicado).
 */
export function hasDuplicateLabel(items: LabelRef[], label: string, exceptId?: string): boolean {
  const wanted = normalizeLabel(label);
  if (!wanted) return false;
  return items.some(
    (i) => i.id !== exceptId && !i.archived_at && normalizeLabel(i.label) === wanted,
  );
}

export interface CatalogRow {
  id: string;
  label: string;
  /** Clave interna de lo que viene sembrado; nula en lo que el usuario agregó. */
  code: string | null;
  behavior: string | null;
  archived_at: string | null;
}

/**
 * Lo que se ofrece en un selector: los elementos activos, más el que ya tiene asignado el registro que se edita
 * aunque se haya archivado después (para no perderlo de vista ni borrarlo al guardar). Conserva el orden recibido.
 */
export function selectableOptions(rows: CatalogRow[], currentId?: string | null): CatalogOption[] {
  return rows
    .filter((r) => !r.archived_at || r.id === currentId)
    .map((r) => ({ id: r.id, label: r.label, behavior: r.behavior, archived: !!r.archived_at }));
}
