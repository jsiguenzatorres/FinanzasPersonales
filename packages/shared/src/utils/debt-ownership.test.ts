import { describe, expect, it } from 'vitest';
import {
  outstandingCharges,
  ownershipOf,
  scopedAmount,
  splitBalance,
  splitCardBalance,
  splitCardDue,
  splitDebt,
  splitLike,
  sumSplits,
  type CardCharge,
  type CardLoanClaim,
} from './debt-ownership';

const ana = { key: 'ana', name: 'Persona A' };
const beto = { key: 'beto', name: 'Persona B' };
const TODAY = '2026-12-24';

describe('splitBalance', () => {
  it('sin nadie más, todo es propio', () => {
    expect(splitBalance(500, [])).toEqual({ total: 500, own: 500, family: 0, people: [] });
  });

  it('suma lo de una misma persona y ordena de mayor a menor', () => {
    const split = splitBalance(500, [
      { ...beto, amount: 50 },
      { ...ana, amount: 100 },
      { ...beto, amount: 70 },
    ]);
    expect(split.people.map((p) => [p.key, p.amount])).toEqual([
      ['beto', 120],
      ['ana', 100],
    ]);
    expect(split).toMatchObject({ own: 280, family: 220 });
  });

  it('nunca pasa del saldo, y las partes cuadran al centavo', () => {
    const split = splitBalance(100, [
      { ...ana, amount: 100 },
      { ...beto, amount: 100 },
      { key: 'c', name: 'Persona C', amount: 100 },
    ]);
    expect(split.own).toBe(0);
    expect(split.people.reduce((sum, p) => sum + Math.round(p.amount * 100), 0)).toBe(10_000);
  });

  it('un saldo a favor no es deuda de nadie', () => {
    expect(splitBalance(-20, [{ ...ana, amount: 50 }])).toEqual({
      total: -20,
      own: -20,
      family: 0,
      people: [],
    });
  });
});

describe('splitDebt', () => {
  it('un crédito pedido entero para un familiar es suyo mientras lo deba', () => {
    expect(splitDebt(800, 1000, [{ ...ana, owed: 900, original: 1000 }])).toMatchObject({
      own: 0,
      family: 800,
    });
  });

  it('si la persona ya pagó y el banco aún no, esa parte pasa a ser propia', () => {
    expect(splitDebt(1000, 1000, [{ ...ana, owed: 700, original: 1000 }])).toMatchObject({
      own: 300,
      family: 700,
    });
  });

  it('un crédito a medias se reparte en proporción a lo prestado', () => {
    expect(splitDebt(500, 1000, [{ ...ana, owed: 400, original: 400 }])).toMatchObject({
      own: 300,
      family: 200,
    });
  });
});

describe('outstandingCharges', () => {
  it('los pagos cubren primero lo más antiguo', () => {
    const charges: CardCharge[] = [
      { id: 'viejo', date: '2026-10-01', amount: 500 },
      { id: 'nuevo', date: '2026-12-01', amount: 100 },
    ];
    expect(Object.fromEntries(outstandingCharges(150, charges, TODAY))).toEqual({
      viejo: { billed: 50, pending: 0 },
      nuevo: { billed: 100, pending: 0 },
    });
  });

  it('el mismo día manda lo registrado después', () => {
    const charges: CardCharge[] = [
      { id: 'a', date: '2026-12-01', order: '1', amount: 100 },
      { id: 'b', date: '2026-12-01', order: '2', amount: 100 },
    ];
    expect(outstandingCharges(100, charges, TODAY).get('b')).toEqual({ billed: 100, pending: 0 });
    expect(outstandingCharges(100, charges, TODAY).get('a')).toEqual({ billed: 0, pending: 0 });
  });

  it('las cuotas por facturar siguen pendientes aunque la compra sea antigua', () => {
    const charges: CardCharge[] = [
      {
        id: 'cuotas',
        date: '2026-10-05',
        amount: 1200,
        plan: {
          total_amount: 1200,
          installments_count: 12,
          installment_amount: 100,
          first_billing_date: '2026-10-20',
          status: 'active',
        },
      },
      { id: 'super', date: '2026-12-22', amount: 80 },
    ];
    // Facturadas 3 (oct, nov, dic); quedan 900 por facturar, el súper y la cuota de diciembre.
    expect(Object.fromEntries(outstandingCharges(1080, charges, TODAY))).toEqual({
      cuotas: { billed: 100, pending: 900 },
      super: { billed: 80, pending: 0 },
    });
  });

  it('un plan con intereses reparte el capital sin perder centavos', () => {
    const plan = {
      total_amount: 1000,
      installments_count: 3,
      installment_amount: 346.75,
      interest_rate_annual: 24,
      first_billing_date: '2026-11-20',
      status: 'active',
    };
    const result = outstandingCharges(
      1000,
      [{ id: 'x', date: '2026-11-02', amount: 1000, plan }],
      TODAY,
    ).get('x')!;
    expect(Math.round((result.billed + result.pending) * 100)).toBe(100_000);
    expect(result.billed).toBeGreaterThan(result.pending);
  });
});

describe('splitCardBalance y splitCardDue', () => {
  const loan = (over: Partial<CardLoanClaim> = {}): CardLoanClaim => ({
    ...ana,
    owed: 500,
    chargeId: 'familia',
    share: 1,
    ...over,
  });

  it('una compra ajena ya pagada al banco no convierte en ajenas las compras nuevas', () => {
    const charges: CardCharge[] = [
      { id: 'familia', date: '2026-08-01', amount: 500 },
      { id: 'mia', date: '2026-12-10', amount: 100 },
    ];
    expect(splitCardBalance(100, charges, [loan()], TODAY)).toMatchObject({ own: 100, family: 0 });
    expect(splitCardBalance(600, charges, [loan()], TODAY)).toMatchObject({
      own: 100,
      family: 500,
    });
  });

  it('de una compra compartida solo cuenta la parte de la persona', () => {
    const charges: CardCharge[] = [{ id: 'familia', date: '2026-12-01', amount: 200 }];
    expect(splitCardBalance(200, charges, [loan({ owed: 80, share: 0.4 })], TODAY)).toMatchObject({
      own: 120,
      family: 80,
    });
  });

  it('en cuotas, el próximo pago solo incluye lo facturado de la persona', () => {
    const charges: CardCharge[] = [
      {
        id: 'familia',
        date: '2026-12-01',
        amount: 1200,
        plan: {
          total_amount: 1200,
          installments_count: 12,
          installment_amount: 100,
          first_billing_date: '2026-12-15',
          status: 'active',
        },
      },
      { id: 'mia', date: '2026-12-10', amount: 60 },
    ];
    const claims = [loan({ owed: 1200 })];
    expect(splitCardBalance(1260, charges, claims, TODAY)).toMatchObject({ own: 60, family: 1200 });
    expect(splitCardDue(160, 1260, charges, claims, TODAY)).toMatchObject({ own: 60, family: 100 });
    // Ya abonó su primera cuota: lo exigible es del usuario, que tiene ese dinero.
    expect(splitCardDue(160, 1260, charges, [loan({ owed: 1100 })], TODAY)).toMatchObject({
      own: 160,
      family: 0,
    });
  });

  it('un cargo que no está en la tarjeta no reparte nada', () => {
    expect(splitCardBalance(300, [], [loan()], TODAY).family).toBe(0);
  });
});

describe('utilidades', () => {
  const mixed = splitBalance(1000, [{ ...ana, amount: 400 }]);

  it('splitLike conserva la proporción en la cuota mensual', () => {
    expect(splitLike(mixed, 55)).toMatchObject({ total: 55, own: 33, family: 22 });
    expect(splitLike(splitBalance(0, []), 55)).toMatchObject({ own: 55, family: 0 });
  });

  it('sumSplits junta personas y cuadra', () => {
    const sum = sumSplits([
      mixed,
      splitBalance(100, [{ ...ana, amount: 100 }]),
      splitBalance(50, []),
    ]);
    expect(sum).toMatchObject({ total: 1150, own: 650, family: 500 });
    expect(sum.people).toHaveLength(1);
  });

  it('clasifica y elige el monto de cada vista', () => {
    expect(ownershipOf(mixed)).toBe('mixed');
    expect(ownershipOf(splitBalance(5, []))).toBe('own');
    expect(ownershipOf(splitBalance(5, [{ ...ana, amount: 9 }]))).toBe('family');
    expect([
      scopedAmount(mixed, 'all'),
      scopedAmount(mixed, 'own'),
      scopedAmount(mixed, 'family'),
    ]).toEqual([1000, 600, 400]);
  });
});
