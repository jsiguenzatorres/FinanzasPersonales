import { describe, expect, it } from 'vitest';
import { historyOffsets, historyPoints, historyTicks } from './history';
import { snapshotDue } from './snapshot';

const row = (snapshot_date: string, total_assets = 100, total_liabilities = 40, currency = 'USD') => ({
  snapshot_date,
  total_assets,
  total_liabilities,
  net_worth: total_assets - total_liabilities,
  currency,
});

describe('historial de patrimonio', () => {
  it('toca guardar sin historial o a la semana', () => {
    expect(snapshotDue(null, '2026-12-26')).toBe(true);
    expect(snapshotDue('2026-12-20', '2026-12-26')).toBe(false);
    expect(snapshotDue('2026-12-19', '2026-12-26')).toBe(true);
    expect(snapshotDue('2026-12-26', '2026-12-26')).toBe(false);
  });

  it('muestra un año, en la moneda actual y en orden', () => {
    const rows = [row('2026-12-01'), row('2025-12-25'), row('2025-12-26'), row('2026-05-01', 1, 0, 'EUR')];
    expect(historyPoints(rows, '2026-12-26', 'USD').map((p) => p.date)).toEqual(['2025-12-26', '2026-12-01']);
  });

  it('las marcas cubren todos los valores, también negativos o iguales', () => {
    for (const values of [[-350, 120], [2180, 2180], [0, 0], [-90, -80], [5, 98000]]) {
      const ticks = historyTicks(values);
      expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values));
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(Math.max(...values));
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });

  it('coloca los puntos según la fecha', () => {
    const points = historyPoints([row('2026-12-01'), row('2026-12-08'), row('2026-12-29')], '2026-12-29', 'USD');
    expect(historyOffsets(points)).toEqual([0, 25, 100]);
  });
});
