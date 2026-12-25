import { describe, expect, it } from 'vitest';
import { messageLimitError, startOfMonth } from './message-limit';

describe('messageLimitError', () => {
  it('Free: 5 al día y 15 al mes', () => {
    expect(messageLimitError('free', { today: 4, month: 14 })).toBeNull();
    expect(messageLimitError('free', { today: 5, month: 5 })).toContain('límite diario');
    expect(messageLimitError('free', { today: 0, month: 15 })).toContain('15 mensajes de este mes');
  });

  it('Starter: 5 al día y 30 al mes; Pro no tiene tope mensual', () => {
    expect(messageLimitError('starter', { today: 5, month: 6 })).toContain('límite diario');
    expect(messageLimitError('starter', { today: 0, month: 30 })).toContain('30 mensajes');
    expect(messageLimitError('pro', { today: 49, month: 900 })).toBeNull();
  });

  it('un plan desconocido usa los límites de Free', () => {
    expect(messageLimitError(null, { today: 0, month: 15 })).not.toBeNull();
  });
});

it('el mes empieza a la medianoche de El Salvador', () => {
  // 31 de diciembre, 8 p. m. en El Salvador: en UTC ya es enero.
  expect(startOfMonth(new Date('2027-01-01T02:00:00Z')).toISOString()).toBe('2026-12-01T06:00:00.000Z');
});
