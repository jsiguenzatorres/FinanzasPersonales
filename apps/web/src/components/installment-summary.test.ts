import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InstallmentSummary } from './installment-summary';
import type { InstallmentPlan } from '@/lib/installments/queries';

const plan = (over: Partial<InstallmentPlan> = {}): InstallmentPlan => ({
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  card_id: '33333333-3333-4333-8333-333333333333',
  transaction_id: '44444444-4444-4444-8444-444444444444',
  description: 'Ventilador',
  total_amount: 90,
  installments_count: 3,
  installment_amount: 30,
  interest_rate_annual: 0,
  first_billing_date: '2027-01-15',
  status: 'active',
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
  ...over,
});

const html = (p: InstallmentPlan, today: string, cardLabel = 'Banco Ejemplo Oro') =>
  renderToStaticMarkup(
    createElement(InstallmentSummary, { plan: p, cardLabel, currency: 'USD', today }),
  );

describe('InstallmentSummary', () => {
  it('antes del primer corte: faltan todas, con la próxima fecha y su valor', () => {
    const salida = html(plan(), '2027-01-10');
    expect(salida).toContain('3 cuotas de');
    expect(salida).toContain('con Banco Ejemplo Oro');
    expect(salida).toContain('faltan 3 por facturar');
    expect(salida).toContain('15 de enero de 2027');
  });

  it('a mitad del plan cuenta las que faltan', () => {
    const salida = html(plan(), '2027-02-20');
    expect(salida).toContain('faltan 1 por facturar');
    expect(salida).toContain('15 de marzo de 2027');
  });

  it('con todas facturadas lo dice y no muestra próxima cuota', () => {
    const salida = html(plan(), '2027-03-15');
    expect(salida).toContain('ya se facturaron todas');
    expect(salida).not.toContain('Próxima cuota');
  });

  it('un plan cancelado avisa que todo el saldo se cobra junto', () => {
    const salida = html(plan({ status: 'cancelled' }), '2027-01-10');
    expect(salida).toContain('Las cuotas se cancelaron');
    expect(salida).not.toContain('faltan');
  });

  it('sin tarjeta conocida no inventa un nombre', () => {
    expect(html(plan(), '2027-01-10', '')).not.toContain(' con ');
  });

  it('ofrece editar las cuotas de un plan activo, con el id del plan', () => {
    const salida = html(plan(), '2027-01-10');
    expect(salida).toContain(
      'href="/app/tarjetas/planes/11111111-1111-4111-8111-111111111111/editar"',
    );
    expect(salida).toContain('Editar cuotas');
  });

  it('un plan cancelado no se puede editar', () => {
    expect(html(plan({ status: 'cancelled' }), '2027-01-10')).not.toContain('Editar cuotas');
  });
});
