import { describe, expect, it, vi } from 'vitest';
import { cancelPlansOfTransaction, createInstallmentPlan, readInstallmentForm } from './create';

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const on = (extra: Record<string, string> = {}) =>
  formData({
    installments_enabled: 'on',
    installments_count: '3',
    first_billing_date: '2027-01-15',
    ...extra,
  });

describe('readInstallmentForm', () => {
  it('sin la casilla marcada no hay plan, aunque lleguen los demás campos', () => {
    expect(
      readInstallmentForm(
        formData({ installments_count: '3', first_billing_date: '2027-01-15' }),
        '2027-01-10',
      ),
    ).toEqual({
      ok: true,
      plan: null,
    });
  });

  it('con la casilla marcada devuelve el plan', () => {
    expect(readInstallmentForm(on(), '2027-01-10')).toEqual({
      ok: true,
      plan: { installments_count: 3, first_billing_date: '2027-01-15', interest_rate_annual: 0 },
    });
  });

  describe('con intereses', () => {
    const conInteres = (extra: Record<string, string> = {}) =>
      on({ installments_kind: 'interest', interest_rate_annual: '24', ...extra });

    it('devuelve el plan con la tasa anual', () => {
      expect(readInstallmentForm(conInteres(), '2027-01-10')).toEqual({
        ok: true,
        plan: { installments_count: 3, first_billing_date: '2027-01-15', interest_rate_annual: 24 },
      });
    });

    it('acepta decimales en la tasa', () => {
      const result = readInstallmentForm(
        conInteres({ interest_rate_annual: '18.5' }),
        '2027-01-10',
      );
      expect(result.ok && result.plan?.interest_rate_annual).toBe(18.5);
    });

    it('sin tasa, con tasa 0 o con una tasa que no es número, pide la tasa (no asume una)', () => {
      for (const rate of ['', '   ', '0', 'x']) {
        const result = readInstallmentForm(
          conInteres({ interest_rate_annual: rate }),
          '2027-01-10',
        );
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toMatch(/tasa/i);
      }
      const sinCampo = readInstallmentForm(on({ installments_kind: 'interest' }), '2027-01-10');
      expect(sinCampo.ok).toBe(false);
    });

    it('rechaza una tasa negativa o mayor a 100 %', () => {
      for (const rate of ['-5', '100.01', '250']) {
        expect(
          readInstallmentForm(conInteres({ interest_rate_annual: rate }), '2027-01-10').ok,
        ).toBe(false);
      }
    });

    it('si se eligió «sin intereses», ignora cualquier tasa que llegue', () => {
      const result = readInstallmentForm(
        on({ installments_kind: 'interest_free', interest_rate_annual: '24' }),
        '2027-01-10',
      );
      expect(result).toEqual({
        ok: true,
        plan: { installments_count: 3, first_billing_date: '2027-01-15', interest_rate_annual: 0 },
      });
    });

    it('sigue exigiendo el primer corte válido y no anterior a la compra', () => {
      expect(
        readInstallmentForm(conInteres({ first_billing_date: '2027-01-09' }), '2027-01-10').ok,
      ).toBe(false);
      expect(
        readInstallmentForm(conInteres({ first_billing_date: '2027-02-30' }), '2027-01-10').ok,
      ).toBe(false);
    });
  });

  it('acepta que el primer corte sea el mismo día de la compra', () => {
    expect(readInstallmentForm(on({ first_billing_date: '2027-01-10' }), '2027-01-10').ok).toBe(
      true,
    );
  });

  it('rechaza un primer corte anterior a la compra', () => {
    const result = readInstallmentForm(on({ first_billing_date: '2027-01-09' }), '2027-01-10');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('anterior a la compra');
  });

  it('rechaza un número de cuotas fuera de 2 a 60 o que no es entero', () => {
    for (const count of ['0', '1', '61', '2.5', '-3', 'x', '']) {
      expect(readInstallmentForm(on({ installments_count: count }), '2027-01-10').ok).toBe(false);
    }
  });

  it('rechaza una fecha mal escrita o ausente', () => {
    expect(readInstallmentForm(on({ first_billing_date: '15/01/2027' }), '2027-01-10').ok).toBe(
      false,
    );
    expect(readInstallmentForm(on({ first_billing_date: '' }), '2027-01-10').ok).toBe(false);
  });

  it('rechaza una fecha con formato correcto pero que no existe', () => {
    for (const date of ['2027-13-45', '2027-02-30', '2027-00-10']) {
      const result = readInstallmentForm(on({ first_billing_date: date }), '2027-01-10');
      expect(result).toEqual({ ok: false, error: 'Indica una fecha válida para el primer corte.' });
    }
  });
});

describe('cancelPlansOfTransaction', () => {
  it('cancela los planes vigentes de la compra: los activos y también los ya completados', async () => {
    const calls: Array<[string, unknown]> = [];
    const chain = {
      eq: (column: string, value: unknown) => {
        calls.push([column, value]);
        return chain;
      },
      in: (column: string, values: unknown) => {
        calls.push([column, values]);
        return Promise.resolve({ error: null });
      },
    };
    const update = vi.fn(() => chain);
    const supabase = { from: vi.fn(() => ({ update })) };

    const ok = await cancelPlansOfTransaction(
      supabase as unknown as Parameters<typeof cancelPlansOfTransaction>[0],
      'tx-1',
    );

    expect(ok).toBe(true);
    expect(supabase.from).toHaveBeenCalledWith('cc_installment_plans');
    expect(update).toHaveBeenCalledWith({ status: 'cancelled' });
    expect(calls).toEqual([
      ['transaction_id', 'tx-1'],
      ['status', ['active', 'completed']],
    ]);
  });
});

describe('cancelPlansOfTransaction cuando la base falla', () => {
  it('devuelve false para que quien elimina la compra no siga adelante', async () => {
    const chain = {
      eq: () => chain,
      in: () => Promise.resolve({ error: { message: 'falló' } }),
    };
    const supabase = { from: () => ({ update: () => chain }) };
    expect(
      await cancelPlansOfTransaction(
        supabase as unknown as Parameters<typeof cancelPlansOfTransaction>[0],
        'tx-1',
      ),
    ).toBe(false);
  });
});

describe('createInstallmentPlan', () => {
  const args = (over: Record<string, unknown> = {}) => ({
    userId: 'u1',
    cardId: 'c1',
    transactionId: 't1',
    description: 'Refrigeradora Ejemplo',
    total: 1200,
    plan: { installments_count: 12, first_billing_date: '2027-01-15' },
    ...over,
  });
  const clientWith = (error: unknown = null) => {
    const insert = vi.fn(() => Promise.resolve({ error }));
    const supabase = { from: vi.fn(() => ({ insert })) };
    return {
      insert,
      supabase: supabase as unknown as Parameters<typeof createInstallmentPlan>[0],
    };
  };

  it('sin intereses reparte el total y guarda la tasa en 0', async () => {
    const { insert, supabase } = clientWith();
    const result = await createInstallmentPlan(
      supabase,
      args({
        total: 100,
        plan: { installments_count: 3, first_billing_date: '2027-01-15' },
      }) as never,
    );
    expect(result).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        total_amount: 100,
        installment_amount: 33.33,
        interest_rate_annual: 0,
      }),
    );
  });

  it('con intereses guarda el capital como total, la cuota nivelada y la tasa', async () => {
    const { insert, supabase } = clientWith();
    const result = await createInstallmentPlan(
      supabase,
      args({
        plan: {
          installments_count: 12,
          first_billing_date: '2027-01-15',
          interest_rate_annual: 24,
        },
      }) as never,
    );
    expect(result).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'u1',
        card_id: 'c1',
        transaction_id: 't1',
        total_amount: 1200,
        installments_count: 12,
        installment_amount: 113.47,
        interest_rate_annual: 24,
        first_billing_date: '2027-01-15',
        status: 'active',
      }),
    );
  });

  it('con una tasa minúscula la cuota guardada igual cubre el capital (lo que exige la base)', async () => {
    const { insert, supabase } = clientWith();
    await createInstallmentPlan(
      supabase,
      args({
        total: 100,
        plan: {
          installments_count: 3,
          first_billing_date: '2027-01-15',
          interest_rate_annual: 0.01,
        },
      }) as never,
    );
    const saved = (insert.mock.calls[0] as unknown as [{ installment_amount: number }])[0];
    expect(saved.installment_amount * 3).toBeGreaterThanOrEqual(100);
  });

  it('rechaza un monto demasiado pequeño para tantas cuotas, con o sin intereses', async () => {
    for (const interest_rate_annual of [0, 24]) {
      const { insert, supabase } = clientWith();
      const result = await createInstallmentPlan(
        supabase,
        args({
          total: 0.05,
          plan: { installments_count: 12, first_billing_date: '2027-01-15', interest_rate_annual },
        }) as never,
      );
      expect(result.ok).toBe(false);
      expect(insert).not.toHaveBeenCalled();
    }
  });

  it('si la base rechaza el plan, avisa que no se registró la compra', async () => {
    const { supabase } = clientWith({ message: 'falló' });
    const result = await createInstallmentPlan(supabase, args() as never);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('No se registró la compra');
  });
});
