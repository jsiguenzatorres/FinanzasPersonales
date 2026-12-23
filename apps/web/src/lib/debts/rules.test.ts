import { describe, expect, it } from 'vitest';
import { debtOptionLabel, pendingByCurrency } from './rules';

describe('debtOptionLabel', () => {
  it('muestra el nombre, a quién se le pidió y la referencia si la hay', () => {
    expect(
      debtOptionLabel({ name: 'Crédito uno', creditor: 'Cooperativa Ejemplo', reference: null }),
    ).toBe('Crédito uno — Cooperativa Ejemplo');
    expect(
      debtOptionLabel({
        name: 'Crédito uno',
        creditor: 'Cooperativa Ejemplo',
        reference: 'REF-123',
      }),
    ).toBe('Crédito uno — Cooperativa Ejemplo (ref. REF-123)');
  });
});

describe('pendingByCurrency', () => {
  it('suma lo que falta por cobrar de los préstamos activos, por moneda', () => {
    const loans = [
      { balance: 100.1, currency: 'USD', status: 'active' },
      { balance: 50.2, currency: 'USD', status: 'active' },
      { balance: 30, currency: 'EUR', status: 'active' },
    ];
    expect(pendingByCurrency(loans)).toEqual([
      { currency: 'EUR', amount: 30 },
      { currency: 'USD', amount: 150.3 },
    ]);
  });

  it('no cuenta los préstamos pagados ni los incobrables', () => {
    expect(
      pendingByCurrency([
        { balance: 0, currency: 'USD', status: 'paid' },
        { balance: 80, currency: 'USD', status: 'written_off' },
        { balance: 20, currency: 'USD', status: 'active' },
      ]),
    ).toEqual([{ currency: 'USD', amount: 20 }]);
  });

  it('sin préstamos activos no devuelve nada', () => {
    expect(pendingByCurrency([])).toEqual([]);
    expect(pendingByCurrency([{ balance: 5, currency: 'USD', status: 'paid' }])).toEqual([]);
  });
});
