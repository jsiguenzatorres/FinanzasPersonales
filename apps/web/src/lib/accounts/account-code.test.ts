import { describe, expect, it } from 'vitest';
import { maskAccountCode } from './account-code';

describe('maskAccountCode', () => {
  it('muestra solo los últimos 4 y oculta el resto', () => {
    expect(maskAccountCode('000-000-001234-5')).toBe('•••• 2345');
    expect(maskAccountCode('0000000000')).toBe('•••• 0000');
  });

  it('ignora guiones, espacios y puntos al contar', () => {
    expect(maskAccountCode('ES91 2100 0418 4502 0005 1332')).toBe('•••• 1332');
    expect(maskAccountCode('12.34-5')).toBe('•••• 2345');
  });

  it('un código corto (4 o menos) se muestra tal cual, porque ya no revela más', () => {
    expect(maskAccountCode('1234')).toBe('1234');
    expect(maskAccountCode('78-1')).toBe('781');
  });

  it('sin código devuelve null', () => {
    expect(maskAccountCode(null)).toBeNull();
    expect(maskAccountCode(undefined)).toBeNull();
    expect(maskAccountCode('')).toBeNull();
    expect(maskAccountCode(' - . ')).toBeNull();
  });
});
