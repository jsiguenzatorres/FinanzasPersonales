import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InstallmentFields } from './installment-fields';

type Props = Parameters<typeof InstallmentFields>[0];
const html = (props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(InstallmentFields, {
      amount: '90',
      currency: 'USD',
      purchaseDate: '2026-12-10',
      cutDay: 15,
      ...props,
    }),
  );

describe('InstallmentFields', () => {
  it('empieza con la casilla sin marcar y no manda campos de cuotas', () => {
    const salida = html();
    expect(salida).toContain('name="installments_enabled"');
    expect(salida).toContain('Pagar en cuotas');
    expect(salida).not.toContain('name="installments_kind"');
    expect(salida).not.toContain('name="interest_rate_annual"');
    expect(salida).not.toContain('name="installments_count"');
    expect(salida).not.toContain('name="first_billing_date"');
    expect(salida).not.toMatch(/checked/);
  });

  it('explica que el banco reserva el total pero cobra cada cuota en su corte', () => {
    expect(html()).toContain('solo cobra cada cuota en su corte');
  });
});
