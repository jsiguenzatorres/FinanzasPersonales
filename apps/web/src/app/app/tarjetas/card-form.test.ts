import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// El formulario importa acciones de servidor (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/credit-cards/actions', () => ({
  createCreditCardAction: vi.fn(),
  editCreditCardAction: vi.fn(),
}));

const { CardForm } = await import('./card-form');

type Props = Parameters<typeof CardForm>[0];

const html = (props: Props) => renderToStaticMarkup(createElement(CardForm, props));

const credito: NonNullable<Props['initial']> = {
  id: '11111111-1111-4111-8111-111111111111',
  card_type: 'credit',
  bank_name: 'Banco Ejemplo',
  card_name: 'Visa Oro',
  card_brand: 'Visa',
  card_number_mask: '1234',
  currency: 'USD',
  credit_limit: 1500,
  cut_day: 10,
  payment_due_day: 28,
  interest_rate_annual_pct: 36,
  min_payment_pct: 5,
  opening_balance: 250,
  debit_account_name: null,
};

const debito: NonNullable<Props['initial']> = {
  ...credito,
  id: '22222222-2222-4222-8222-222222222222',
  card_type: 'debit',
  card_name: 'Débito Nómina',
  credit_limit: null,
  cut_day: null,
  payment_due_day: null,
  min_payment_pct: null,
  opening_balance: 0,
  debit_account_name: 'Cuenta nómina',
};

describe('CardForm — alta', () => {
  const salida = html({
    currencies: ['USD'],
    debitAccounts: [{ id: 'a', name: 'Cuenta nómina', currency: 'USD' }],
  });

  it('ofrece elegir entre Crédito y Débito, y empieza en Crédito', () => {
    expect(salida).toContain('Tipo de tarjeta');
    expect(salida).toContain('Crédito');
    expect(salida).toContain('Débito');
    expect(salida).toContain('name="card_type" value="credit"');
  });

  it('crédito pide límite, corte y pago, y la deuda inicial en vez del saldo actual', () => {
    expect(salida).toContain('Límite de crédito');
    expect(salida).toContain('Día de corte');
    expect(salida).toContain('Día de pago');
    expect(salida).toContain('Deuda que ya tiene la tarjeta (opcional)');
    expect(salida).toContain('name="opening_balance"');
    expect(salida).not.toContain('Saldo actual');
    expect(salida).not.toContain('name="current_balance"');
  });

  it('crédito no muestra la cuenta de débito', () => {
    expect(salida).not.toContain('name="debit_account_id"');
  });
});

describe('CardForm — edición de crédito', () => {
  const salida = html({ currencies: [], debitAccounts: [], initial: credito });

  it('muestra el tipo fijo, la deuda inicial y los datos de crédito con sus valores', () => {
    expect(salida).toContain('Tipo:');
    expect(salida).toContain('name="card_id"');
    expect(salida).toContain('value="250"'); // deuda inicial
    expect(salida).toContain('value="1500"'); // límite
    expect(salida).toContain('value="36"'); // tasa en porcentaje
    expect(salida).not.toContain('Tipo de tarjeta'); // el tipo no se cambia al editar
    expect(salida).not.toContain('name="currency"'); // la moneda tampoco
  });
});

describe('CardForm — edición de débito', () => {
  const salida = html({ currencies: [], debitAccounts: [], initial: debito });

  it('muestra la cuenta asociada y nada de límite, cortes ni saldo', () => {
    expect(salida).toContain('Cuenta asociada');
    expect(salida).toContain('Cuenta nómina');
    expect(salida).toContain('name="card_type" value="debit"');
    expect(salida).not.toContain('Límite de crédito');
    expect(salida).not.toContain('Día de corte');
    expect(salida).not.toContain('Día de pago');
    expect(salida).not.toContain('name="opening_balance"');
    expect(salida).not.toContain('name="debit_account_id"'); // no se puede cambiar la cuenta
  });
});

describe('CardForm — banco que ya no está en la lista', () => {
  it('se conserva como opción al editar para no perderlo', () => {
    const salida = html({
      currencies: [],
      debitAccounts: [],
      initial: { ...credito, bank_name: 'Banco de Otro País' },
    });
    expect(salida).toContain('Banco de Otro País');
  });
});
