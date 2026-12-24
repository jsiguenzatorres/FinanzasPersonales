import { describe, expect, it } from 'vitest';
import { CATALOG_UI, isManagedKind } from './config';

describe('CATALOG_UI', () => {
  const kinds = Object.keys(CATALOG_UI);

  it('cada catálogo tiene su propia pantalla de Configuración', () => {
    const paths = Object.values(CATALOG_UI).map((ui) => ui.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(path).toMatch(/^\/app\/configuracion\/[a-z-]+$/);
  });

  it('un catálogo con valor interno propone uno que existe en su lista', () => {
    for (const kind of kinds) {
      const behavior = CATALOG_UI[kind as keyof typeof CATALOG_UI].behavior;
      if (behavior) expect(Object.keys(behavior.labels)).toContain(behavior.defaultValue);
    }
  });

  it('se apoyan en un valor interno los tipos de ingreso, de meta, de activo y de deuda, las categorías de viaje, los tipos de espacio y las modalidades de entrega', () => {
    expect(kinds.filter((k) => CATALOG_UI[k as keyof typeof CATALOG_UI].behavior).sort()).toEqual([
      'asset_type',
      'goal_type',
      'income_type',
      'liability_type',
      'loan_delivery_mode',
      'space_kind',
      'trip_expense_category',
    ]);
  });

  it('isManagedKind reconoce solo los catálogos que ya se administran', () => {
    for (const kind of [
      'bank',
      'income_type',
      'loan_category',
      'loan_delivery_mode',
      'relationship',
      'goal_type',
      'asset_type',
      'liability_type',
      'trip_expense_category',
      'space_kind',
      'trip_preference',
    ])
      expect(isManagedKind(kind)).toBe(true);
    expect(isManagedKind('otro')).toBe(false);
  });
});
