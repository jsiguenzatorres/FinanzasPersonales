import { describe, expect, it } from 'vitest';
import { simulateDebtPayoff } from '@flowfinance/shared/utils';
import { buildPdf } from '@/lib/reports/pdf';
import { buildXlsx } from '@/lib/reports/xlsx';
import { payoffReport, planMonth } from './payoff-report';

const debts = [
  {
    id: 'a',
    name: 'Préstamo Ejemplo',
    current_balance: 1200,
    interest_rate_annual: 12,
    monthly_payment: 100,
  },
  {
    id: 'b',
    name: 'Tarjeta Ejemplo',
    current_balance: 600,
    interest_rate_annual: 30,
    monthly_payment: 50,
  },
];

const report = payoffReport({
  debts,
  plan: { label: 'Avalancha', result: simulateDebtPayoff(debts, 50, 'avalanche') },
  other: { label: 'Bola de nieve', result: simulateDebtPayoff(debts, 50, 'snowball') },
  extraMonthly: 50,
  scope: 'all',
  currency: 'USD',
  today: '2026-12-24',
});

describe('planMonth', () => {
  it('el mes 1 es el siguiente y cruza el año', () => {
    expect(planMonth('2026-12-24', 1)).toBe('ene 2027');
    expect(planMonth('2026-01-31', 1)).toBe('feb 2026');
    expect(planMonth('2026-12-24', 13)).toBe('ene 2028');
  });
});

describe('payoffReport', () => {
  const [order, monthly, detail] = report.tables;

  it('lista las deudas en el orden de ataque, con su total', () => {
    expect(order!.rows.map((row) => row.cells[0])).toEqual([
      '1. Tarjeta Ejemplo',
      '2. Préstamo Ejemplo',
      'Total',
    ]);
    expect(order!.rows.at(-1)!.cells[3]).toBe(1800);
  });

  it('lo pagado es el saldo de hoy más los intereses, y termina en cero', () => {
    const column = (i: number) => monthly!.rows.reduce((sum, row) => sum + Number(row.cells[i]), 0);
    expect(column(1)).toBeCloseTo(1800 + column(2), 2);
    expect(order!.rows.at(-1)!.cells[5]).toBeCloseTo(column(2), 2);
    expect(monthly!.rows.at(-1)!.cells[3]).toBe(0);
    expect(monthly!.rows).toHaveLength(Number(report.kpis![0]!.value));
  });

  it('se convierte en PDF y en Excel', () => {
    const now = new Date('2026-12-24T18:00:00Z');
    expect(buildPdf(report, now).byteLength).toBeGreaterThan(1000);
    expect(buildXlsx(report, now).byteLength).toBeGreaterThan(1000);
  });

  it('el detalle por deuda va solo en el Excel y el gráfico no pasa de 13 columnas', () => {
    expect(detail!.excelOnly).toBe(true);
    const chart = report.charts![0]!;
    expect(chart.kind === 'columns' && chart.labels.length).toBeLessThanOrEqual(13);
    expect(chart.kind === 'columns' && chart.series[0]!.values.at(-1)).toBe(0);
  });
});
