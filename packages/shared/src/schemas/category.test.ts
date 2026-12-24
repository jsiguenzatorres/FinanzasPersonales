import { describe, expect, it } from 'vitest';
import {
  categoryCreateSchema,
  categoryNameOverrideSchema,
  categoryNameRestoreSchema,
  categoryQuickCreateSchema,
} from './category';

const GROUP_ID = '33333333-3333-4333-8333-333333333333';

describe('categoryQuickCreateSchema', () => {
  it('acepta lo mismo que el alta normal y recorta el nombre', () => {
    const parsed = categoryQuickCreateSchema.parse({ name: '  Gas propano ', parent_id: GROUP_ID, money_class: 'need' });
    expect(parsed).toEqual({ name: 'Gas propano', parent_id: GROUP_ID, money_class: 'need' });
  });

  it('permite pedir la subcategoría inicial para un grupo nuevo', () => {
    const parsed = categoryQuickCreateSchema.parse({ name: 'Mascotas', money_class: 'want', icon: '🐶', with_first_subcategory: true });
    expect(parsed.with_first_subcategory).toBe(true);
  });

  it('rechaza nombre vacío, clase de gasto inválida y grupo que no es un uuid', () => {
    expect(categoryQuickCreateSchema.safeParse({ name: '   ', money_class: 'need' }).success).toBe(false);
    expect(categoryQuickCreateSchema.safeParse({ name: 'Algo', money_class: 'otra' }).success).toBe(false);
    expect(categoryQuickCreateSchema.safeParse({ name: 'Algo', money_class: 'need', parent_id: 'no-es-uuid' }).success).toBe(false);
  });

  it('el alta normal no conoce with_first_subcategory (no se cuela por ahí)', () => {
    const parsed = categoryCreateSchema.parse({ name: 'Algo', money_class: 'need', with_first_subcategory: true });
    expect(parsed).not.toHaveProperty('with_first_subcategory');
  });
});

describe('categoryNameOverrideSchema', () => {
  it('acepta el nombre propio y le quita los espacios de los lados', () => {
    expect(categoryNameOverrideSchema.parse({ category_id: GROUP_ID, name: '  Juegos y pasatiempos ' })).toEqual({
      category_id: GROUP_ID,
      name: 'Juegos y pasatiempos',
    });
  });

  it('rechaza un nombre vacío, uno de más de 60 caracteres y un id que no es uuid', () => {
    expect(categoryNameOverrideSchema.safeParse({ category_id: GROUP_ID, name: '   ' }).success).toBe(false);
    expect(categoryNameOverrideSchema.safeParse({ category_id: GROUP_ID, name: 'x'.repeat(61) }).success).toBe(false);
    expect(categoryNameOverrideSchema.safeParse({ category_id: 'abc', name: 'Algo' }).success).toBe(false);
  });
});

describe('categoryNameRestoreSchema', () => {
  it('pide solo la categoría', () => {
    expect(categoryNameRestoreSchema.safeParse({ category_id: GROUP_ID }).success).toBe(true);
    expect(categoryNameRestoreSchema.safeParse({}).success).toBe(false);
  });
});
