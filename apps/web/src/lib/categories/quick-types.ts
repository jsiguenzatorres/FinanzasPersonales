/** Resultado del alta rápida de una categoría desde un formulario (no redirige: el formulario sigue donde estaba). */
export interface CategoryRef {
  id: string;
  name: string;
  parent_id: string | null;
}

export interface GroupRef {
  id: string;
  name: string;
  icon: string | null;
}

export type QuickCategoryResult =
  | { ok: true; category: CategoryRef; group: GroupRef }
  | { ok: false; error: string };
