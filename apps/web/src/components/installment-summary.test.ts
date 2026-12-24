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

describe('InstallmentSummary con intereses', () => {
  // $1,200 al 24 % en 12 cuotas de $113.47; primer corte el 15 de enero de 2027.
  const conInteres = (over: Partial<InstallmentPlan> = {}) =>
    plan({
      description: 'Refrigeradora',
      total_amount: 1200,
      installments_count: 12,
      installment_amount: 113.47,
      interest_rate_annual: 24,
      ...over,
    });

  it('dice la tasa en lugar de «sin intereses»', () => {
    const salida = html(conInteres(), '2027-01-10');
    expect(salida).toContain('12 cuotas de');
    expect(salida).toContain('al 24 % anual');
    expect(salida).not.toContain('sin intereses');
  });

  it('antes del primer corte falta todo el capital y ningún interés se ha facturado', () => {
    const salida = html(conInteres(), '2027-01-10');
    expect(salida).toContain('faltan 12 por facturar');
    expect(salida).toContain('de capital');
    expect(salida).toContain('$1,200.00');
    expect(salida).toContain('$0.00 ya facturados de $161.67 en total');
  });

  it('a mitad de camino muestra el interés ya facturado y el capital que queda', () => {
    // Dos cortes facturados: capital pendiente $1,019.27 e intereses $24.00 + $22.21.
    const salida = html(conInteres(), '2027-02-20');
    expect(salida).toContain('faltan 10 por facturar');
    expect(salida).toContain('$1,019.27');
    expect(salida).toContain('$46.21 ya facturados de $161.67 en total');
    expect(salida).toContain('15 de marzo de 2027');
  });

  it('al terminar todo el interés quedó facturado', () => {
    const salida = html(conInteres(), '2028-01-15');
    expect(salida).toContain('ya se facturaron todas');
    expect(salida).toContain('$161.67 ya facturados de $161.67 en total');
  });

  it('un plan con intereses se puede editar antes del primer corte, no después (ya hay interés registrado)', () => {
    expect(html(conInteres(), '2027-01-10')).toContain('Editar cuotas');
    expect(html(conInteres(), '2027-01-15')).not.toContain('Editar cuotas');
    expect(html(conInteres(), '2027-02-20')).not.toContain('Editar cuotas');
    expect(html(conInteres(), '2028-01-15')).not.toContain('Editar cuotas');
  });

  it('un plan con intereses cancelado también lo dice', () => {
    const salida = html(conInteres({ status: 'cancelled' }), '2027-01-10');
    expect(salida).toContain('al 24 % anual');
    expect(salida).toContain('Las cuotas se cancelaron');
  });
});
