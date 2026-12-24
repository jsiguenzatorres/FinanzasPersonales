import { describe, expect, it } from 'vitest';
import { applyCategoryNames } from './names';

const COMIDA = { id: 'g1', name: 'Comida', icon: '🍽️' };
const VIDEOJUEGOS = { id: 'c1', name: 'Videojuegos / Hobbies', icon: null };
const GAS = { id: 'c2', name: 'Gas propano', icon: null };

describe('applyCategoryNames', () => {
  it('pone el nombre propio a las categorías que el usuario renombró y deja el resto igual', () => {
    const salida = applyCategoryNames(
      [COMIDA, VIDEOJUEGOS, GAS],
      new Map([['c1', 'Juegos y pasatiempos']]),
    );
    expect(salida.map((c) => c.name)).toEqual(['Comida', 'Juegos y pasatiempos', 'Gas propano']);
  });

  it('conserva los demás datos de la fila', () => {
    const [grupo] = applyCategoryNames([COMIDA], new Map([['g1', 'Alimentos']]));
    expect(grupo).toEqual({ id: 'g1', name: 'Alimentos', icon: '🍽️' });
  });

  it('sin nombres propios devuelve la misma lista', () => {
    const lista = [COMIDA, GAS];
    expect(applyCategoryNames(lista, new Map())).toBe(lista);
  });

  it('no modifica las filas originales', () => {
    applyCategoryNames([VIDEOJUEGOS], new Map([['c1', 'Otro']]));
    expect(VIDEOJUEGOS.name).toBe('Videojuegos / Hobbies');
  });

  it('ignora nombres propios de categorías que no están en la lista', () => {
    expect(applyCategoryNames([GAS], new Map([['zzz', 'Nada']]))).toEqual([GAS]);
  });
});
