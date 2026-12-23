import { describe, expect, it } from 'vitest';
import { mergeGroup } from './options';

const COMIDA = { id: 'g1', name: 'Comida', icon: '🍽️' };

describe('mergeGroup', () => {
  it('agrega un grupo nuevo al final', () => {
    const mascotas = { id: 'g2', name: 'Mascotas', icon: '🐶' };
    expect(mergeGroup([COMIDA], mascotas)).toEqual([COMIDA, mascotas]);
  });

  it('no duplica un grupo que ya está y devuelve la misma lista', () => {
    const groups = [COMIDA];
    expect(mergeGroup(groups, { ...COMIDA })).toBe(groups);
  });
});
