import { describe, expect, it } from 'vitest';
import { cardStatementSchema } from '@flowfinance/shared/schemas';
import {
  currentStatement,
  dueAtCut,
  lastCutDate,
  proposedDueDate,
  statementDue,
} from './statement';
import { savedMessage } from './statement-message';

const move = (kind: string, amount: number, transaction_date: string) => ({
  card_id: 'c1',
  kind,
  amount,
  transaction_date,
});

describe('fechas del estado de cuenta', () => {
  it('toma el último corte que ya llegó', () => {
    expect(lastCutDate(15, '2026-12-24')).toBe('2026-12-15');
    expect(lastCutDate(15, '2026-12-15')).toBe('2026-12-15');
    expect(lastCutDate(28, '2027-01-05')).toBe('2026-12-28');
  });
  it('usa el último día cuando el mes no tiene el día de corte', () => {
    expect(lastCutDate(31, '2027-03-10')).toBe('2027-02-28');
    expect(lastCutDate(31, '2028-02-29')).toBe('2028-02-29');
    expect(lastCutDate(31, '2027-04-30')).toBe('2027-04-30');
  });
  it('propone el primer día de pago después del corte', () => {
    expect(proposedDueDate('2026-12-15', 5)).toBe('2027-01-05');
    expect(proposedDueDate('2026-12-05', 25)).toBe('2026-12-25');
    expect(proposedDueDate('2026-12-15', 15)).toBe('2027-01-15');
  });
  it('deja de estar vigente cuando llega el corte siguiente', () => {
    const list = [{ cut_date: '2026-11-15' }, { cut_date: '2026-12-15' }];
    expect(currentStatement(list, '2027-01-14')).toEqual({ cut_date: '2026-12-15' });
    expect(currentStatement(list, '2027-01-15')).toBeNull();
    expect(currentStatement([], '2027-01-14')).toBeNull();
  });
});

describe('lo que falta pagar', () => {
  const statement = { cut_date: '2026-12-15', payment_no_interest: 650, minimum_payment: 40 };
  it('resta solo los pagos hechos después del corte', () => {
    const movements = [
      move('cc_payment', 100, '2026-12-15'),
      move('cc_payment', 30.5, '2026-12-16'),
      move('cc_charge', 80, '2026-12-17'),
    ];
    expect(statementDue(statement, movements)).toEqual({ total: 619.5, minimum: 9.5 });
  });
  it('nunca queda en negativo', () => {
    expect(statementDue(statement, [move('cc_payment', 700, '2026-12-20')])).toEqual({
      total: 0,
      minimum: 0,
    });
  });
});

describe('comparar con los registros', () => {
  it('deshace lo que pasó después del corte', () => {
    const movements = [
      move('cc_charge', 80, '2026-12-17'),
      move('cc_payment', 200, '2026-12-18'),
      move('refund', 10, '2026-12-19'),
      move('cc_charge', 5, '2026-12-15'),
    ];
    // 500 de hoy − 80 + 200 + 10
    expect(dueAtCut(500, movements, [], '2026-12-15')).toBe(630);
  });
  it('aparta las cuotas que faltaban por facturar, aunque el plan ya haya terminado', () => {
    const plan = {
      total_amount: 300,
      installments_count: 3,
      installment_amount: 100,
      interest_rate_annual: 0,
      first_billing_date: '2026-11-15',
    };
    expect(dueAtCut(300, [], [{ ...plan, status: 'completed' }], '2026-12-15')).toBe(200);
    expect(dueAtCut(300, [], [{ ...plan, status: 'cancelled' }], '2026-12-15')).toBe(300);
  });
});

describe('avisos', () => {
  const saved = { interest_added: 0, interest_known: 0, fees_added: 0, in_opening_balance: false };
  it('dice qué se sumó y qué ya estaba', () => {
    expect(
      savedMessage({ ...saved, interest_added: 16, interest_known: 24, fees_added: 5 }, 40),
    ).toBe(
      'Guardado. Se sumaron a tu deuda 16.00 de intereses y 5.00 de comisiones. 24.00 de intereses de compras a cuotas ya estaban.',
    );
    expect(savedMessage(saved, 0)).toBe('Guardado.');
  });
  it('avisa si las cuotas tienen más interés que el que cobró el banco', () => {
    expect(savedMessage({ ...saved, interest_known: 24 }, 10)).toContain('Revisa su tasa');
  });
  it('explica por qué no suma los cobros anteriores a la tarjeta', () => {
    expect(savedMessage({ ...saved, in_opening_balance: true }, 10)).toContain('ya estaban');
  });
});

describe('datos del formulario', () => {
  const valid = {
    card_id: 'cc000000-0000-4000-8000-000000000001',
    cut_date: '2026-12-15',
    due_date: '2027-01-05',
    payment_no_interest: 650,
    minimum_payment: 40,
    interest: 0,
    fees: 0,
  };
  it('acepta lo normal y rechaza lo imposible', () => {
    expect(cardStatementSchema.safeParse(valid).success).toBe(true);
    expect(cardStatementSchema.safeParse({ ...valid, minimum_payment: 651 }).success).toBe(false);
    expect(cardStatementSchema.safeParse({ ...valid, due_date: '2026-12-14' }).success).toBe(false);
    expect(cardStatementSchema.safeParse({ ...valid, interest: -1 }).success).toBe(false);
    expect(cardStatementSchema.safeParse({ ...valid, fees: Number.NaN }).success).toBe(false);
  });
});
