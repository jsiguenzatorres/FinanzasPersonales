import { describe, expect, it } from 'vitest';
import { typeLabel } from './labels';

const FALLBACK = { savings: 'Ahorro', other: 'Otra' };

describe('typeLabel', () => {
  const labels = new Map([['id-moto', 'Comprar una moto']]);

  it('muestra el nombre que el usuario le puso al tipo', () => {
    expect(typeLabel(labels, 'id-moto', 'other', FALLBACK)).toBe('Comprar una moto');
  });

  it('sin tipo de catálogo usa el nombre del valor interno', () => {
    expect(typeLabel(labels, null, 'savings', FALLBACK)).toBe('Ahorro');
    expect(typeLabel(labels, undefined, 'other', FALLBACK)).toBe('Otra');
  });

  it('un id que ya no está en la lista cae al valor interno', () => {
    expect(typeLabel(labels, 'id-borrado', 'savings', FALLBACK)).toBe('Ahorro');
  });

  it('un valor desconocido se muestra tal cual', () => {
    expect(typeLabel(labels, null, 'raro', FALLBACK)).toBe('raro');
  });
});
