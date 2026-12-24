import { describe, expect, it } from 'vitest';
import { debtOptionLabel, linkableLoans, pendingByCurrency } from './rules';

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

describe('linkableLoans', () => {
  const DEBT = 'debt-1';
  const loan = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
    id,
    person_name: name,
    balance: 100,
    original_amount: 100,
    currency: 'USD',
    status: 'active',
    funded_by_debt_id: null as string | null,
    ...extra,
  });

  it('ofrece solo préstamos activos que todavía no usan este crédito', () => {
    const loans = [
      loan('a', 'Ana'),
      loan('b', 'Beto', { status: 'paid' }),
      loan('c', 'Carla', { status: 'written_off' }),
      loan('d', 'Dora', { funded_by_debt_id: DEBT }),
    ];
    expect(linkableLoans(loans, DEBT).map((l) => l.id)).toEqual(['a']);
  });

  it('pone primero los que no tienen crédito y después los que hoy usan otro, cada grupo por nombre', () => {
    const loans = [
      loan('z', 'Zoila', { funded_by_debt_id: 'debt-2' }),
      loan('m', 'maría'),
      loan('a', 'Álvaro', { funded_by_debt_id: 'debt-3' }),
      loan('b', 'Beto'),
    ];
    expect(linkableLoans(loans, DEBT).map((l) => l.id)).toEqual(['b', 'm', 'a', 'z']);
  });

  it('no modifica la lista recibida', () => {
    const loans = [loan('b', 'Beto'), loan('a', 'Ana')];
    linkableLoans(loans, DEBT);
    expect(loans.map((l) => l.id)).toEqual(['b', 'a']);
  });

  it('sin préstamos devuelve una lista vacía', () => {
    expect(linkableLoans([], DEBT)).toEqual([]);
  });
});
