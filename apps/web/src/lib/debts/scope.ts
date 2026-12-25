import type { DebtScope, DebtSplit } from '@flowfinance/shared/utils';

/** Cómo viaja en la dirección de la página: `?de=propias`. */
const PARAM: Record<DebtScope, string | null> = {
  all: null,
  own: 'propias',
  family: 'familiares',
};

export const SCOPE_LABELS: Record<DebtScope, string> = {
  all: 'Todas',
  own: 'Propias',
  family: 'Familiares o amigos',
};

export function parseScope(value: string | string[] | undefined): DebtScope {
  return value === PARAM.own ? 'own' : value === PARAM.family ? 'family' : 'all';
}

export function scopeHref(path: string, scope: DebtScope): string {
  if (!PARAM[scope]) return path;
  return `${path}${path.includes('?') ? '&' : '?'}de=${PARAM[scope]}`;
}

/** «Para Ana», «Para Ana y Beto» o «Para Ana y 2 más»; vacío si la deuda es solo propia. */
export function peopleLabel(split: DebtSplit): string {
  const [first, ...others] = split.people;
  if (!first) return '';
  if (others.length === 0) return `Para ${first.name}`;
  if (others.length === 1) return `Para ${first.name} y ${others[0]!.name}`;
  return `Para ${first.name} y ${others.length} más`;
}
