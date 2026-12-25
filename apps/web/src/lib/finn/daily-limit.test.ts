import { describe, expect, it } from 'vitest';
import { takeAiUse } from './daily-limit';

const now = new Date('2026-12-24T18:00:00Z');

describe('takeAiUse', () => {
  it('deja pasar hasta el límite y luego explica por qué no', () => {
    for (let i = 0; i < 5; i += 1) expect(takeAiUse('a', 'subscriptions', { now })).toBeNull();
    expect(takeAiUse('a', 'subscriptions', { now })).toContain('5 análisis de suscripciones');
  });

  it('cada usuario y cada función cuentan aparte', () => {
    expect(takeAiUse('b', 'subscriptions', { now })).toBeNull();
    expect(takeAiUse('a', 'category', { now })).toBeNull();
  });

  it('respeta el tope del plan si es menor', () => {
    expect(takeAiUse('c', 'receipt', { now, max: 1 })).toBeNull();
    expect(takeAiUse('c', 'receipt', { now, max: 1 })).toContain('1 lecturas');
  });

  it('vuelve a empezar a la medianoche del usuario, no a la de UTC', () => {
    expect(
      takeAiUse('a', 'subscriptions', { now: new Date('2026-12-25T03:00:00Z') }),
    ).not.toBeNull();
    expect(takeAiUse('a', 'subscriptions', { now: new Date('2026-12-25T06:00:00Z') })).toBeNull();
  });
});
