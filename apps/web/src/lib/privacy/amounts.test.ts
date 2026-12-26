import { describe, expect, it } from 'vitest';
import { hasAmount, HIDE_AMOUNTS_SCRIPT } from './amounts';

const money = (value: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(value);

describe('hasAmount', () => {
  it.each(['USD', 'EUR', 'GTQ', 'HNL', 'CRC', 'MXN', 'COP', 'BTC'])(
    'reconoce un monto en %s como lo escribe la app',
    (currency) => {
      expect(hasAmount(money(1234.5, currency))).toBe(true);
      expect(hasAmount(money(-7, currency))).toBe(true);
    },
  );

  it.each(['Saldo: $1,200.00', 'debe $15', '$ 3', '12.00 USD', '0.5 BTC', '+$5.00'])(
    'oculta «%s»',
    (text) => {
      expect(hasAmount(text)).toBe(true);
    },
  );

  it.each([
    'Efectivo (USD)',
    'Cuenta · •••• 0000 (USD)',
    '26 de diciembre de 2026',
    '75% utilizado',
    'IVA 13%',
    'Te quedan 5 de 7 mensajes',
    'Cuota #2',
    '',
  ])('deja ver «%s»', (text) => {
    expect(hasAmount(text)).toBe(false);
  });
});

it('el script de carga pone la clase solo si se pidió ocultar', () => {
  const run = (stored: string | null) => {
    const added: string[] = [];
    new Function('localStorage', 'document', HIDE_AMOUNTS_SCRIPT)(
      { getItem: () => stored },
      { documentElement: { classList: { add: (c: string) => added.push(c) } } },
    );
    return added;
  };
  expect(run('1')).toEqual(['hide-amounts']);
  expect(run(null)).toEqual([]);
});
