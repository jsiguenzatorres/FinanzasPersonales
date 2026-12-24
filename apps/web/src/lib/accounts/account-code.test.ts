import { describe, expect, it } from 'vitest';
import { maskAccountCode, accountSelectLabel, withAccountLabels } from './account-code';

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

describe('accountSelectLabel', () => {
  it('agrega los últimos 4 del código al nombre', () => {
    expect(accountSelectLabel({ name: 'Nómina', account_number_mask: '0123-4567-8901' })).toBe(
      'Nómina · •••• 8901',
    );
  });

  it('un código corto se muestra tal cual', () => {
    expect(accountSelectLabel({ name: 'Nómina', account_number_mask: '0000' })).toBe(
      'Nómina · 0000',
    );
  });

  it('sin código deja solo el nombre', () => {
    expect(accountSelectLabel({ name: 'Efectivo', account_number_mask: null })).toBe('Efectivo');
    expect(accountSelectLabel({ name: 'Efectivo' })).toBe('Efectivo');
    expect(accountSelectLabel({ name: 'Efectivo', account_number_mask: ' - ' })).toBe('Efectivo');
  });
});

describe('withAccountLabels', () => {
  const rows = [
    { id: 'a', name: 'Nómina', currency: 'USD', account_number_mask: '0123-4567-8901' },
    { id: 'b', name: 'Ahorro', currency: 'USD', account_number_mask: null },
  ];

  it('arma el nombre con los últimos 4 y conserva el resto de los datos', () => {
    expect(withAccountLabels(rows)).toEqual([
      { id: 'a', name: 'Nómina · •••• 8901', currency: 'USD' },
      { id: 'b', name: 'Ahorro', currency: 'USD' },
    ]);
  });

  it('no pasa el código completo al navegador', () => {
    const salida = JSON.stringify(withAccountLabels(rows));
    expect(salida).not.toContain('0123');
    expect(salida).not.toContain('4567');
    expect(salida).not.toContain('account_number_mask');
  });

  it('acepta null o una lista vacía', () => {
    expect(withAccountLabels(null)).toEqual([]);
    expect(withAccountLabels(undefined)).toEqual([]);
    expect(withAccountLabels([])).toEqual([]);
  });

  it('no modifica la lista recibida', () => {
    withAccountLabels(rows);
    expect(rows[0]).toEqual({
      id: 'a',
      name: 'Nómina',
      currency: 'USD',
      account_number_mask: '0123-4567-8901',
    });
  });
});
