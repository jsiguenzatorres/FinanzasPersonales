import { describe, expect, it } from 'vitest';
import { LIST_STEP, cutByDate, visibleCount } from './visible';

describe('lista por partes', () => {
  it('ignora valores raros de la dirección', () => {
    for (const bad of [undefined, 'x', '-5', '1', '3.5', ['400', '5']]) expect(visibleCount(bad)).toBe(LIST_STEP);
    expect(visibleCount('400')).toBe(400);
  });

  it('no parte un día a la mitad', () => {
    const rows = ['03', '02', '02', '02', '01'];
    expect(cutByDate(rows, 2, (d) => d)).toEqual(['03', '02', '02', '02']);
    expect(cutByDate(rows, 4, (d) => d)).toHaveLength(4);
    expect(cutByDate(rows, 9, (d) => d)).toEqual(rows);
  });
});
