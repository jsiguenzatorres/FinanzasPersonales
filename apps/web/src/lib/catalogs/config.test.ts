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

  it('solo tipos de ingreso y modalidades de entrega se apoyan en un valor interno', () => {
    expect(kinds.filter((k) => CATALOG_UI[k as keyof typeof CATALOG_UI].behavior).sort()).toEqual([
      'income_type',
      'loan_delivery_mode',
    ]);
  });

  it('isManagedKind reconoce solo los catálogos que ya se administran', () => {
    for (const kind of ['bank', 'income_type', 'loan_category', 'loan_delivery_mode'])
      expect(isManagedKind(kind)).toBe(true);
    expect(isManagedKind('relationship')).toBe(false);
    expect(isManagedKind('otro')).toBe(false);
  });
});
