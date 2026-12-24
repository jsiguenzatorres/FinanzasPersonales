/** Lógica pura de las categorías de gasto configurables (sin base de datos, para poder probarla). */

export interface CategoryNode {
  id: string;
  parent_id: string | null;
  is_system: boolean;
  user_id: string | null;
}

/**
 * Qué filas cambian al ocultar o mostrar una categoría.
 * - Un grupo arrastra a todas sus subcategorías (ocultar el grupo «Vivienda» oculta también «Alquiler», etc.).
 * - Mostrar una subcategoría vuelve a mostrar también su grupo; si no, quedaría suelta bajo un grupo oculto.
 *   Ocultar una subcategoría no toca al grupo ni a sus hermanas.
 * Las del sistema se ocultan con una fila en `user_hidden_categories`; las propias, archivándolas (`archived_at`).
 */
export function planVisibilityChange(
  target: CategoryNode,
  children: CategoryNode[],
  parent: CategoryNode | null,
  visible: boolean,
): { systemIds: string[]; ownIds: string[] } {
  const nodes = new Map<string, CategoryNode>([[target.id, target]]);

  if (target.parent_id === null) {
    for (const child of children) nodes.set(child.id, child);
  } else if (visible && parent) {
    nodes.set(parent.id, parent);
  }

  const all = [...nodes.values()];
  return {
    systemIds: all.filter((n) => n.is_system).map((n) => n.id),
    ownIds: all.filter((n) => !n.is_system).map((n) => n.id),
  };
}

/**
 * Quita de una lista de opciones las categorías que el usuario ocultó. `keepIds` conserva las que ya están en uso
 * (la categoría de un gasto o una suscripción que se está editando, o un grupo ya presupuestado): si desaparecieran
 * del selector, guardar el formulario las borraría sin que el usuario lo note.
 */
export function withoutHidden<T extends { id: string }>(
  items: T[],
  hidden: ReadonlySet<string>,
  keepIds: Iterable<string | null | undefined> = [],
): T[] {
  const keep = new Set<string>();
  for (const id of keepIds) if (id) keep.add(id);
  return items.filter((item) => !hidden.has(item.id) || keep.has(item.id));
}

function normalize(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** ¿Son el mismo nombre? Sin distinguir mayúsculas, tildes ni espacios de más. */
export function sameName(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

/** ¿Ya hay una categoría con ese nombre entre las hermanas? Sin distinguir mayúsculas, tildes ni espacios de más. */
export function hasDuplicateName(siblings: { id: string; name: string }[], name: string, ignoreId?: string): boolean {
  const wanted = normalize(name);
  return siblings.some((s) => s.id !== ignoreId && normalize(s.name) === wanted);
}
