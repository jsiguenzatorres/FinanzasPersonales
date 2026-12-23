import { describe, expect, it } from 'vitest';
import { createSendBudget, MAX_REMINDERS_PER_LENDER_PER_RUN } from './limits';

describe('createSendBudget', () => {
  it('permite hasta el tope y bloquea el siguiente envío del mismo titular', () => {
    const budget = createSendBudget(3);
    expect([1, 2, 3].map(() => budget.tryTake('titular-a'))).toEqual([true, true, true]);
    expect(budget.tryTake('titular-a')).toBe(false);
    expect(budget.tryTake('titular-a')).toBe(false);
  });

  it('el tope de un titular no gasta el de otro', () => {
    const budget = createSendBudget(1);
    expect(budget.tryTake('titular-a')).toBe(true);
    expect(budget.tryTake('titular-a')).toBe(false);
    expect(budget.tryTake('titular-b')).toBe(true);
  });

  it('cada corrida arranca de cero', () => {
    const first = createSendBudget(1);
    first.tryTake('titular-a');
    expect(first.tryTake('titular-a')).toBe(false);
    expect(createSendBudget(1).tryTake('titular-a')).toBe(true);
  });

  it('usa un tope razonable por defecto', () => {
    expect(MAX_REMINDERS_PER_LENDER_PER_RUN).toBeGreaterThan(0);
    expect(MAX_REMINDERS_PER_LENDER_PER_RUN).toBeLessThanOrEqual(100);
    const budget = createSendBudget();
    const taken = Array.from({ length: MAX_REMINDERS_PER_LENDER_PER_RUN + 5 }, () => budget.tryTake('t')).filter(Boolean);
    expect(taken).toHaveLength(MAX_REMINDERS_PER_LENDER_PER_RUN);
  });
});
