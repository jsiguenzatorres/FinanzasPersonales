import { describe, expect, it } from 'vitest';
import { balanceAt, compareStatement, matchStatement, type BankRow } from './statement';

const row = (id: string, date: string, delta: number) => ({ id, date, delta, label: id });
const bank = (index: number, date: string, amount: number, direction: 'in' | 'out'): BankRow => ({
  index,
  date,
  amount,
  direction,
  description: 'x',
});

describe('conciliar con el banco', () => {
  it('el saldo al corte no incluye lo fechado después', () => {
    expect(balanceAt(100.1, [{ delta: -20.05 }, { delta: 0.1 }])).toBe(120.05);
  });

  it('cuadra cuando lo sin marcar es justo lo que el banco aún no registra', () => {
    const rows = [row('a', '2026-12-01', 500), row('b', '2026-12-02', -0.1), row('c', '2026-12-03', -0.2)];
    // La app dice 499.70; el banco todavía no registró «c».
    expect(compareStatement(499.7, rows, new Set(['a', 'b']), 499.9)).toEqual({
      expected: 499.9,
      difference: 0,
    });
    expect(compareStatement(499.7, rows, new Set(), 499.9).difference).toBe(499.9);
  });

  it('empareja por monto, sentido y fecha cercana, sin repetir un movimiento', () => {
    const rows = [
      row('lejos', '2026-12-01', -10),
      row('exacto', '2026-12-10', -10),
      row('ingreso', '2026-12-10', 10),
    ];
    const { matched, missing } = matchStatement(
      [
        bank(1, '2026-12-11', 10, 'out'),
        bank(2, '2026-12-10', 10, 'out'),
        bank(3, '2026-12-13', 10, 'in'),
        bank(4, '2026-12-20', 10, 'in'),
      ],
      rows,
    );
    // El renglón con fecha exacta gana el movimiento aunque venga después en el archivo.
    expect([...matched].sort()).toEqual(['exacto', 'ingreso']);
    expect(missing.map((m) => m.index)).toEqual([1, 4]);
  });
});
