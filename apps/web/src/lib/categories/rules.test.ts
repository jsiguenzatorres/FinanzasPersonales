import { describe, expect, it } from 'vitest';
import { hasDuplicateName, planVisibilityChange, sameName, withoutHidden, type CategoryNode } from './rules';

const nodo = (id: string, parent_id: string | null, is_system: boolean): CategoryNode => ({
  id,
  parent_id,
  is_system,
  user_id: is_system ? null : 'u1',
});

const grupo = nodo('g', null, true);
const subSistema = nodo('s1', 'g', true);
const subPropia = nodo('p1', 'g', false);

describe('planVisibilityChange', () => {
  it('ocultar un grupo arrastra a sus subcategorías: las del sistema se ocultan, las propias se archivan', () => {
    const plan = planVisibilityChange(grupo, [subSistema, subPropia], null, false);
    expect(plan.systemIds.sort()).toEqual(['g', 's1']);
    expect(plan.ownIds).toEqual(['p1']);
  });

  it('mostrar un grupo devuelve también a todas sus subcategorías', () => {
    const plan = planVisibilityChange(grupo, [subSistema, subPropia], null, true);
    expect(plan.systemIds.sort()).toEqual(['g', 's1']);
    expect(plan.ownIds).toEqual(['p1']);
  });

  it('ocultar una subcategoría no toca a su grupo ni a sus hermanas', () => {
    const plan = planVisibilityChange(subSistema, [], grupo, false);
    expect(plan).toEqual({ systemIds: ['s1'], ownIds: [] });
  });

  it('mostrar una subcategoría vuelve a mostrar su grupo para que no quede suelta', () => {
    const plan = planVisibilityChange(subPropia, [], grupo, true);
    expect(plan.systemIds).toEqual(['g']);
    expect(plan.ownIds).toEqual(['p1']);
  });

  it('un grupo propio sin subcategorías cambia solo él', () => {
    const propio = nodo('gp', null, false);
    expect(planVisibilityChange(propio, [], null, false)).toEqual({ systemIds: [], ownIds: ['gp'] });
  });
});

describe('withoutHidden', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('quita las ocultas', () => {
    expect(withoutHidden(items, new Set(['b']))).toEqual([{ id: 'a' }, { id: 'c' }]);
  });

  it('conserva una oculta si ya está en uso (para no borrarla al guardar un formulario de edición)', () => {
    expect(withoutHidden(items, new Set(['b', 'c']), ['b'])).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('ignora ids vacíos en keepIds y no cambia nada si no hay ocultas', () => {
    expect(withoutHidden(items, new Set(), [null, undefined, ''])).toEqual(items);
    expect(withoutHidden(items, new Set(['a']), [null])).toEqual([{ id: 'b' }, { id: 'c' }]);
  });
});

describe('hasDuplicateName', () => {
  const hermanas = [
    { id: '1', name: 'Restaurantes' },
    { id: '2', name: 'Cafeterías' },
  ];

  it('detecta el mismo nombre sin distinguir mayúsculas, tildes ni espacios de más', () => {
    expect(hasDuplicateName(hermanas, '  restaurantes ')).toBe(true);
    expect(hasDuplicateName(hermanas, 'CAFETERIAS')).toBe(true);
    expect(hasDuplicateName(hermanas, 'Cafeterías  y   más')).toBe(false);
  });

  it('un nombre distinto no choca', () => {
    expect(hasDuplicateName(hermanas, 'Panadería')).toBe(false);
  });

  it('al renombrar se ignora la propia categoría', () => {
    expect(hasDuplicateName(hermanas, 'Restaurantes', '1')).toBe(false);
    expect(hasDuplicateName(hermanas, 'Restaurantes', '2')).toBe(true);
  });
});

describe('sameName', () => {
  it('ignora mayúsculas, tildes y espacios de más', () => {
    expect(sameName('Cafeterías', '  cafeterias ')).toBe(true);
    expect(sameName('Videojuegos  / Hobbies', 'videojuegos / hobbies')).toBe(true);
  });

  it('distingue nombres distintos', () => {
    expect(sameName('Cine', 'Cines')).toBe(false);
  });
});
