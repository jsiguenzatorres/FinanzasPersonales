import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/installments/actions', () => ({ updateInstallmentPlanAction: vi.fn() }));

const { PlanEditForm } = await import('./plan-edit-form');

type Props = Parameters<typeof PlanEditForm>[0];
const html = (props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(PlanEditForm, {
      planId: '11111111-1111-4111-8111-111111111111',
      currency: 'USD',
      totalAmount: 90,
      installmentsCount: 3,
      installmentAmount: 30,
      firstBillingDate: '2027-01-15',
      purchaseDate: '2026-12-10',
      today: '2027-02-20',
      ...props,
    }),
  );

describe('PlanEditForm', () => {
  it('parte de los datos guardados y manda el plan en un campo oculto', () => {
    const salida = html();
    expect(salida).toContain('name="plan_id"');
    expect(salida).toContain('value="11111111-1111-4111-8111-111111111111"');
    expect(salida).toContain('name="installments_count"');
    expect(salida).toContain('value="3"');
    expect(salida).toContain('name="first_billing_date"');
    expect(salida).toContain('value="2027-01-15"');
    expect(salida).toContain('Guardar cuotas');
  });

  it('muestra la vista previa con el valor de cada cuota y el último corte', () => {
    const salida = html();
    expect(salida).toContain('3 cuotas de');
    expect(salida).toContain('$30.00');
    expect(salida).toContain('15 de marzo de 2027');
  });

  it('sin cambios no advierte sobre lo facturado', () => {
    expect(html()).not.toContain('Con estos datos');
  });

  it('el primer corte no puede ser anterior a la compra (si se conoce)', () => {
    const campoFecha = (salida: string) => /<input type="date"[^>]*>/.exec(salida)?.[0] ?? '';
    expect(campoFecha(html())).toContain('min="2026-12-10"');
    expect(campoFecha(html({ purchaseDate: null }))).not.toContain('min=');
  });

  it('ofrece los plazos usuales', () => {
    const salida = html();
    for (const plazo of ['3 cuotas', '6 cuotas', '12 cuotas', '24 cuotas']) {
      expect(salida).toContain(plazo);
    }
  });

  it('permite volver sin guardar', () => {
    expect(html()).toContain('href="/app/tarjetas"');
  });
});
