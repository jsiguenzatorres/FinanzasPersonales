import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DebtOption } from '@flowfinance/shared/schemas';

// El selector importa el alta rápida (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/debts/actions', () => ({ createDebtQuickAction: vi.fn() }));

const { DebtSelect } = await import('./debt-select');

type Props = Parameters<typeof DebtSelect>[0];
const html = (props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(DebtSelect, {
      name: 'funded_by_debt_id',
      label: '¿Con qué crédito lo financiaste?',
      debts,
      currencies: [{ code: 'USD' }, { code: 'EUR' }],
      ...props,
    }),
  );

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const debts: DebtOption[] = [
  {
    id: A,
    name: 'Crédito uno',
    creditor: 'Cooperativa Ejemplo',
    reference: 'REF-123',
    currency: 'USD',
    balance: 500,
  },
  {
    id: B,
    name: 'Crédito dos',
    creditor: 'Banco Ejemplo',
    reference: null,
    currency: 'USD',
    balance: 200,
  },
];

describe('DebtSelect', () => {
  it('envía el id de la deuda con el nombre de campo pedido y ofrece primero «con mi propio dinero»', () => {
    const salida = html();
    expect(salida).toContain('name="funded_by_debt_id"');
    expect(salida.indexOf('Con mi propio dinero')).toBeLessThan(salida.indexOf('Crédito uno'));
    expect(salida).toContain(`<option value="${A}"`);
  });

  it('muestra a quién se le pidió y la referencia', () => {
    const salida = html();
    expect(salida).toContain('Crédito uno — Cooperativa Ejemplo (ref. REF-123)');
    expect(salida).toContain('Crédito dos — Banco Ejemplo');
  });

  it('empieza sin crédito y deja elegido el valor por defecto al editar', () => {
    expect(html()).not.toMatch(/<option value="[^"]+" selected/);
    expect(html({ defaultValue: B })).toMatch(new RegExp(`<option value="${B}" selected`));
  });

  it('sin créditos lo avisa y manda a Deudas', () => {
    const salida = html({ debts: [] });
    expect(salida).toContain('Aún no tienes créditos activos');
    expect(salida).toContain('/app/deudas');
  });

  it('ofrece registrar un crédito nuevo sin abrir el formulario todavía', () => {
    const salida = html();
    expect(salida).toContain('Registrar un crédito nuevo');
    expect(salida).not.toContain('Guardar crédito');
  });
});
