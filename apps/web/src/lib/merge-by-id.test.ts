import { describe, expect, it } from 'vitest';
import { mergeById } from './merge-by-id';

const A = { id: 'a', name: 'Comida' };
const B = { id: 'b', name: 'Mascotas' };
const C = { id: 'c', name: 'Gas propano' };

describe('mergeById', () => {
  it('agrega al final lo que el servidor todavía no trae', () => {
    expect(mergeById([A], [B])).toEqual([A, B]);
  });

  it('no repite lo que el servidor ya trae (p. ej. tras refrescar el formulario)', () => {
    expect(mergeById([A, B], [{ ...B }, C])).toEqual([A, B, C]);
  });

  it('si no hay nada nuevo devuelve la misma lista', () => {
    const fromServer = [A, B];
    expect(mergeById(fromServer, [])).toBe(fromServer);
    expect(mergeById(fromServer, [{ ...A }])).toBe(fromServer);
  });

  it('conserva lo que el servidor trae, aunque lo agregado tenga otro nombre (gana el servidor)', () => {
    expect(mergeById([A], [{ id: 'a', name: 'Comida vieja' }])).toEqual([A]);
  });

  it('no repite lo agregado dos veces', () => {
    expect(mergeById([A], [B, { ...B }])).toEqual([A, B]);
  });
});
