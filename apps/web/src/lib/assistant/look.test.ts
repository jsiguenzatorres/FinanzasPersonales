import { describe, expect, it } from 'vitest';
import { lookFrom } from './look';

describe('icono de MiCartera', () => {
  it('solo cambia con una respuesta conocida', () => {
    expect(lookFrom('female')).toBe('female');
    expect(lookFrom('male')).toBe('male');
    for (const other of [undefined, null, '', 'neutral', 'x', 1]) expect(lookFrom(other)).toBe('neutral');
  });
});
