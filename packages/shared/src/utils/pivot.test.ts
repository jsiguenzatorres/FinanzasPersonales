import { describe, expect, it } from 'vitest';
import {
  OTHER_KEY,
  aggregate,
  buildPivot,
  factsBehind,
  factsInRange,
  filterFacts,
  groupFacts,
  measureValue,
  percentChange,
  type Fact,
  type PivotConfig,
  type PivotDimension,
  type PivotMeasure,
} from './pivot';

let n = 0;
const fact = (over: Partial<Fact> = {}): Fact => ({
  id: `f${++n}`,
  flow: 'expense',
  date: '2026-12-10',
  amount: 10,
  category: 'comida',
  group: 'hogar',
  moneyClass: 'need',
  payment: 'efectivo',
  terms: 'single',
  merchant: 'tienda',
  space: 'personal',
  person: 'me',
  label: 'Compra Ejemplo',
  ...over,
});

const range = { from: '2026-11-01', to: '2026-12-31' };
const config = (over: Partial<PivotConfig> = {}): PivotConfig => ({
  rows: ['category'],
  column: null,
  measure: 'expense',
  grain: 'month',
  range,
  ...over,
});

const facts: Fact[] = [
  fact({ date: '2026-11-05', amount: 40 }),
  fact({ date: '2026-12-02', amount: 25.1, payment: 'visa' }),
  fact({ date: '2026-12-05', amount: 60, category: 'casa', payment: 'visa' }),
  fact({ date: '2026-12-06', amount: 15, category: 'ocio', moneyClass: 'want' }),
  fact({ date: '2026-12-15', amount: 900, flow: 'income', category: 'salario' }),
];

describe('medidas', () => {
  it('gasto, ingreso, neto, cantidad y gasto promedio', () => {
    const total = aggregate(facts);
    const value = (m: PivotMeasure) => measureValue(total, m);
    expect(value('expense')).toBe(140.1);
    expect(value('income')).toBe(900);
    expect(value('net')).toBe(759.9);
    expect(value('count')).toBe(5);
    expect(value('average')).toBe(35.03); // 140.10 / 4 gastos; el ingreso no cuenta
  });

  it('suma en centavos: 0.1 + 0.2 es 0.3', () => {
    expect(measureValue(aggregate([fact({ amount: 0.1 }), fact({ amount: 0.2 })]), 'expense')).toBe(
      0.3,
    );
  });

  it('un reembolso resta del gasto', () => {
    expect(measureValue(aggregate([fact({ amount: 50 }), fact({ amount: -20 })]), 'expense')).toBe(
      30,
    );
  });

  it('sin gastos el promedio es 0, no un error', () => {
    expect(measureValue(aggregate([]), 'average')).toBe(0);
  });
});

describe('filtros', () => {
  it('dentro de una variable suman; entre variables se cruzan', () => {
    expect(filterFacts(facts, { category: ['comida', 'casa'] })).toHaveLength(3);
    expect(filterFacts(facts, { category: ['comida', 'casa'], payment: ['visa'] })).toHaveLength(2);
  });

  it('una variable sin valores no filtra', () => {
    expect(filterFacts(facts, { category: [] })).toHaveLength(5);
  });

  it('`except` ignora el filtro de esa variable y conserva los demás', () => {
    const filters = { category: ['comida'], payment: ['visa'] };
    expect(filterFacts(facts, filters, 'category').map((f) => f.category)).toEqual([
      'comida',
      'casa',
    ]);
  });

  it('filtra por día de la semana', () => {
    // 2026-12-05 es sábado (6) y 2026-12-06 domingo (7).
    expect(filterFacts(facts, { weekday: ['6', '7'] }).map((f) => f.category)).toEqual([
      'casa',
      'ocio',
    ]);
  });

  it('el rango incluye el primer y el último día', () => {
    expect(factsInRange(facts, { from: '2026-12-02', to: '2026-12-06' })).toHaveLength(3);
  });
});

describe('groupFacts', () => {
  it('ordena de mayor a menor y omite lo que no tiene esa medida', () => {
    expect(groupFacts(facts, 'category', 'expense').map((g) => g.key)).toEqual([
      'comida',
      'casa',
      'ocio',
    ]);
    expect(groupFacts(facts, 'category', 'income').map((g) => g.key)).toEqual(['salario']);
  });

  it('el tiempo va en orden cronológico, no por monto', () => {
    expect(groupFacts(facts, 'time', 'expense', 'month').map((g) => g.key)).toEqual([
      '2026-11-01',
      '2026-12-01',
    ]);
  });
});

describe('buildPivot', () => {
  it('categoría por mes, con totales por fila y por columna', () => {
    const table = buildPivot(facts, config({ column: 'time' }));
    expect(table.columns).toEqual(['2026-11-01', '2026-12-01']);
    const comida = table.rows[0]!;
    expect(comida.key).toBe('comida');
    expect(comida.cells['2026-11-01']!.expense).toBe(4000);
    expect(comida.cells['2026-12-01']!.expense).toBe(2510);
    expect(table.columnTotals['2026-12-01']!.expense).toBe(10010);
    expect(table.total.expense).toBe(14010);
  });

  it('los meses sin movimientos también salen como columna', () => {
    const table = buildPivot(
      facts,
      config({ column: 'time', range: { from: '2026-10-01', to: '2026-12-31' } }),
    );
    expect(table.columns).toHaveLength(3);
    expect(table.columnTotals['2026-10-01']).toBeUndefined();
  });

  it('varios niveles de filas: los hijos suman lo de su padre', () => {
    const table = buildPivot(facts, config({ rows: ['payment', 'category'] }));
    const visa = table.rows.find((r) => r.key === 'visa')!;
    expect(visa.children.map((c) => c.path)).toEqual([
      ['visa', 'casa'],
      ['visa', 'comida'],
    ]);
    expect(visa.children.reduce((s, c) => s + c.total.expense, 0)).toBe(visa.total.expense);
  });

  it('si hay demasiadas columnas, junta las menores en «Otros» sin perder dinero', () => {
    const many = Array.from({ length: 12 }, (_, i) => fact({ merchant: `m${i}`, amount: 100 - i }));
    const table = buildPivot(many, config({ column: 'merchant', maxColumns: 5 }));
    expect(table.columns).toEqual(['m0', 'm1', 'm2', 'm3', OTHER_KEY]);
    const sum = Object.values(table.columnTotals).reduce((s, a) => s + a.expense, 0);
    expect(sum).toBe(table.total.expense);
  });

  it('cuadra en cualquier combinación de filas, columnas, división y medida', () => {
    const dims: PivotDimension[] = ['time', 'category', 'payment', 'flow', 'weekday', 'moneyClass'];
    for (const row of dims) {
      for (const second of dims) {
        for (const column of [null, ...dims]) {
          for (const grain of ['week', 'bimester', 'year'] as const) {
            const table = buildPivot(
              facts,
              config({ rows: [row, second], column, grain, measure: 'net', maxColumns: 2 }),
            );
            const net = (a: { income: number; expense: number }) => a.income - a.expense;
            const total = net(table.total);
            expect(table.rows.reduce((s, r) => s + net(r.total), 0)).toBe(total);
            for (const r of table.rows) {
              expect(r.children.reduce((s, c) => s + net(c.total), 0)).toBe(net(r.total));
              if (column) {
                expect(Object.values(r.cells).reduce((s, c) => s + net(c), 0)).toBe(net(r.total));
              }
            }
          }
        }
      }
    }
  });
});

describe('factsBehind', () => {
  it('trae exactamente los movimientos que suman cada celda, también en «Otros»', () => {
    const many = [
      ...facts,
      ...Array.from({ length: 6 }, (_, i) => fact({ payment: `c${i}`, amount: 5 + i })),
    ];
    for (const column of ['time', 'payment'] as const) {
      const cfg = config({ rows: ['category', 'weekday'], column, maxColumns: 3 });
      const table = buildPivot(many, cfg);
      for (const row of table.rows.flatMap((r) => [r, ...r.children])) {
        const all = factsBehind(many, cfg, table.columns, row.path, null);
        expect(aggregate(all).expense).toBe(row.total.expense);
        for (const key of table.columns) {
          const behind = factsBehind(many, cfg, table.columns, row.path, key);
          expect(aggregate(behind).expense).toBe(row.cells[key]?.expense ?? 0);
        }
      }
    }
  });

  it('con la medida de gastos no mezcla ingresos, y ordena del más reciente al más antiguo', () => {
    const list = factsBehind(facts, config(), [], [], null);
    expect(list.map((f) => f.date)).toEqual([
      '2026-12-06',
      '2026-12-05',
      '2026-12-02',
      '2026-11-05',
    ]);
  });
});

describe('percentChange', () => {
  it('sube, baja y no compara contra cero', () => {
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(80, 100)).toBe(-20);
    expect(percentChange(50, 0)).toBeNull();
    expect(percentChange(50, -100)).toBe(150);
  });
});
