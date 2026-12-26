import { describe, expect, it } from 'vitest';
import { startOfMonth } from './month';
import { quotaError, quotaFor } from './quota';

const of = (plan: string | null, plus_until: string | null = null) => ({ plan, plus_until });

describe('cupos por plan', () => {
  it('Gratis: 7 mensajes, 5 recibos y 1 itinerario al mes', () => {
    expect(quotaFor(of('free'), 'message')).toEqual({ month: 7, day: 5 });
    expect(quotaFor(of('free'), 'receipt')).toEqual({ month: 5, day: null });
    expect(quotaFor(of(null), 'itinerary')).toEqual({ month: 1, day: null });
  });

  it('las ayudas con IA tienen su propio cupo', () => {
    expect(quotaFor(of('free'), 'assist')).toEqual({ month: 10, day: null });
    expect(quotaFor(of('pro'), 'assist').month).toBe(500);
    expect(quotaError(of('free'), 'assist', 'month')).toContain('10 ayudas con IA');
  });

  it('Plus: también para los valores starter y elite de la base', () => {
    for (const plan of ['pro', 'starter', 'elite']) {
      expect(quotaFor(of(plan), 'message')).toEqual({ month: 300, day: 50 });
      expect(quotaFor(of(plan), 'receipt').month).toBe(200);
    }
  });

  it('el Plus con fecha vale hasta que vence', () => {
    expect(quotaFor(of('free', '2999-01-01T00:00:00Z'), 'message').month).toBe(300);
    expect(quotaFor(of('free', '2000-01-01T00:00:00Z'), 'message').month).toBe(7);
  });

  it('dice qué se acabó y cuándo vuelve', () => {
    expect(quotaError(of('free'), 'message', 'month')).toBe(
      'Ya usaste tu cupo de este mes: 7 mensajes a MiCartera. El día 1 se renueva.',
    );
    expect(quotaError(of('free'), 'message', 'day')).toContain('5 mensajes');
    expect(quotaError(of('free'), 'itinerary', 'month')).toContain('1 itinerario.');
    expect(quotaError(of('free'), 'receipt', 'month')).toContain('anotar el gasto a mano');
  });
});

it('el mes empieza a la medianoche de El Salvador', () => {
  // 31 de diciembre, 8 p. m. en El Salvador: en UTC ya es enero.
  expect(startOfMonth(new Date('2027-01-01T02:00:00Z')).toISOString()).toBe('2026-12-01T06:00:00.000Z');
});
