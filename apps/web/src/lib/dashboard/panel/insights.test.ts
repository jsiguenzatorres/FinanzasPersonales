import { describe, expect, it } from 'vitest';
import { comparisonRanges, periodOf, type Fact } from '@flowfinance/shared/utils';
import { emptyLabels } from './facts';
import { buildInsights } from './insights';

const labels = emptyLabels();
labels.category = { comida: 'Comida', ocio: 'Ocio', casa: 'Casa', salario: 'Salario' };

let n = 0;
const fact = (
  date: string,
  amount: number,
  category: string,
  flow: Fact['flow'] = 'expense',
): Fact => ({
  id: String(++n),
  flow,
  date,
  amount,
  category,
  group: 'g',
  moneyClass: 'need',
  payment: 'p',
  terms: 'single',
  merchant: 'm',
  space: 'personal',
  person: 'me',
  label: 'Compra Ejemplo',
});
const insights = (facts: Fact[], today = '2026-12-24', of = today) => {
  const period = periodOf(of, 'month');
  return buildInsights({
    facts,
    period,
    comparison: comparisonRanges(period, today),
    today,
    labels,
    money: (v) => `$${Math.round(v)}`,
  });
};
const textOf = (list: ReturnType<typeof insights>, id: string) =>
  list.find((i) => i.id === id)?.text;

describe('buildInsights', () => {
  it('sin movimientos no dice nada', () => {
    expect(insights([])).toEqual([]);
  });

  it('avisa si se gastó más de lo que ingresó', () => {
    const list = insights([
      fact('2026-12-02', 500, 'comida'),
      fact('2026-12-01', 400, 'salario', 'income'),
    ]);
    expect(list[0]).toMatchObject({ id: 'balance', tone: 'warning' });
    expect(list[0]!.text).toBe('Gastaste $100 más de lo que ingresó.');
  });

  it('compara la categoría que más cambió con los mismos días del mes anterior', () => {
    const list = insights([
      fact('2026-11-10', 100, 'comida'),
      fact('2026-11-28', 500, 'comida'), // después del 24: no entra en la comparación
      fact('2026-12-10', 180, 'comida'),
    ]);
    expect(textOf(list, 'change')).toBe(
      'Comida: $80 más que a esta altura del período anterior (+80 %).',
    );
    expect(list.find((i) => i.id === 'change')!.filter).toEqual({
      dimension: 'category',
      value: 'comida',
    });
  });

  it('una categoría que aún no aparece este mes no se celebra como ahorro', () => {
    const list = insights([fact('2026-11-05', 300, 'casa'), fact('2026-12-05', 10, 'comida')]);
    expect(textOf(list, 'change')).toMatch(/^Comida/);
  });

  it('proyecta el cierre por ritmo diario, solo con el período en curso y avanzado', () => {
    const facts = [fact('2026-12-01', 240, 'comida')];
    expect(textOf(insights(facts, '2026-12-24'), 'projection')).toBe(
      'A este ritmo cerrarías con unos $310 en gastos.',
    );
    expect(textOf(insights(facts, '2026-12-03'), 'projection')).toBeUndefined();
    expect(textOf(insights(facts, '2027-01-10', '2026-12-10'), 'projection')).toBeUndefined();
  });

  it('un gasto con fecha futura no infla la proyección', () => {
    const facts = [fact('2026-12-01', 240, 'comida'), fact('2026-12-30', 1000, 'casa')];
    expect(textOf(insights(facts), 'projection')).toBe(
      'A este ritmo cerrarías con unos $310 en gastos.',
    );
  });

  it('nunca pasa de tres viñetas', () => {
    const list = insights([
      fact('2026-11-02', 100, 'comida'),
      fact('2026-12-02', 300, 'comida'),
      fact('2026-12-03', 50, 'ocio'),
      fact('2026-12-04', 20, 'casa'),
      fact('2026-12-01', 900, 'salario', 'income'),
    ]);
    expect(list).toHaveLength(3);
  });
});
