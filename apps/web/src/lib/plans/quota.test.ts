import { describe, expect, it } from 'vitest';
import { startOfMonth } from './month';
import { quotaError, quotaFor } from './quota';

describe('cupos por plan', () => {
  it('Gratis: 7 mensajes, 5 recibos y 1 itinerario al mes', () => {
    expect(quotaFor('free', 'message')).toEqual({ month: 7, day: 5 });
    expect(quotaFor('free', 'receipt')).toEqual({ month: 5, day: null });
    expect(quotaFor(null, 'itinerary')).toEqual({ month: 1, day: null });
  });

  it('Plus: también para los valores starter y elite de la base', () => {
    for (const plan of ['pro', 'starter', 'elite']) {
      expect(quotaFor(plan, 'message')).toEqual({ month: 300, day: 50 });
      expect(quotaFor(plan, 'receipt').month).toBe(200);
    }
  });

  it('dice qué se acabó y cuándo vuelve', () => {
    expect(quotaError('free', 'message', 'month')).toBe(
      'Ya usaste tu cupo de este mes: 7 mensajes a MiCartera. El día 1 se renueva.',
    );
    expect(quotaError('free', 'message', 'day')).toContain('5 mensajes');
    expect(quotaError('free', 'itinerary', 'month')).toContain('1 itinerario.');
    expect(quotaError('free', 'receipt', 'month')).toContain('anotar el gasto a mano');
  });
});

it('el mes empieza a la medianoche de El Salvador', () => {
  // 31 de diciembre, 8 p. m. en El Salvador: en UTC ya es enero.
  expect(startOfMonth(new Date('2027-01-01T02:00:00Z')).toISOString()).toBe('2026-12-01T06:00:00.000Z');
});
