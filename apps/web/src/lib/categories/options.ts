import type { GroupRef } from './quick-types';

/** Agrega un grupo a la lista que ofrece el formulario si todavía no está (p. ej. uno recién creado). */
export function mergeGroup(groups: GroupRef[], group: GroupRef): GroupRef[] {
  return groups.some((g) => g.id === group.id) ? groups : [...groups, group];
}
