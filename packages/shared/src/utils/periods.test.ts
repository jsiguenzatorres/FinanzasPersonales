import { describe, expect, it } from 'vitest';
import {
  TIME_GRAINS,
  addDays,
  availableGrains,
  comparisonRanges,
  defaultGrain,
  enumeratePeriods,
  isIsoDate,
  movePeriod,
  periodEnd,
  periodLongLabel,
  periodOf,
  periodShortLabel,
  periodStart,
  selectionLabel,
} from './periods';

describe('límites de cada período', () => {
  it('ubica una fecha en su período de calendario', () => {
    const bounds = (iso: string) =>
      Object.fromEntries(TIME_GRAINS.map((g) => [g, [periodStart(iso, g), periodEnd(iso, g)]]));
    expect(bounds('2026-12-24')).toEqual({
      day: ['2026-12-24', '2026-12-24'],
      week: ['2026-12-21', '2026-12-27'],
      month: ['2026-12-01', '2026-12-31'],
      bimester: ['2026-11-01', '2026-12-31'],
      quarter: ['2026-10-01', '2026-12-31'],
      fourmonth: ['2026-09-01', '2026-12-31'],
      semester: ['2026-07-01', '2026-12-31'],
      year: ['2026-01-01', '2026-12-31'],
    });
  });

  it('la semana va de lunes a domingo, también al cruzar de año', () => {
    expect(periodStart('2026-12-27', 'week')).toBe('2026-12-21'); // domingo
    expect(periodStart('2026-12-28', 'week')).toBe('2026-12-28'); // lunes
    expect(periodEnd('2026-12-31', 'week')).toBe('2027-01-03');
  });

  it('febrero termina el 28 o el 29', () => {
    expect(periodEnd('2027-02-10', 'month')).toBe('2027-02-28');
    expect(periodEnd('2028-02-10', 'month')).toBe('2028-02-29');
    expect(periodEnd('2028-01-10', 'bimester')).toBe('2028-02-29');
  });

  it('los períodos de un año lo cubren completo, sin huecos ni traslapes', () => {
    const expected = { month: 12, bimester: 6, quarter: 4, fourmonth: 3, semester: 2, year: 1 };
    for (const [grain, count] of Object.entries(expected)) {
      const g = grain as keyof typeof expected;
      const starts = enumeratePeriods({ from: '2026-01-01', to: '2026-12-31' }, g);
      expect(starts).toHaveLength(count);
      starts.forEach((start, i) => {
        const next = starts[i + 1];
        expect(addDays(periodEnd(start, g), 1)).toBe(next ?? '2027-01-01');
      });
    }
  });
});

describe('moverse entre períodos', () => {
  it('avanza y retrocede cruzando de año', () => {
    expect(movePeriod(periodOf('2027-01-10', 'quarter'), -1)).toEqual({
      unit: 'quarter',
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(movePeriod(periodOf('2026-12-24', 'week'), 2).from).toBe('2027-01-04');
  });

  it('un rango a la medida se corre su propia duración', () => {
    expect(movePeriod({ unit: 'custom', from: '2026-12-11', to: '2026-12-20' }, -1)).toEqual({
      unit: 'custom',
      from: '2026-12-01',
      to: '2026-12-10',
    });
  });
});

describe('comparisonRanges', () => {
  it('un período en curso se compara con los mismos días del anterior', () => {
    expect(comparisonRanges(periodOf('2026-12-24', 'month'), '2026-12-24')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-24' },
      previous: { from: '2026-11-01', to: '2026-11-24' },
      partial: true,
    });
  });

  it('si el anterior es más corto, no se pasa de su último día', () => {
    expect(comparisonRanges(periodOf('2027-03-30', 'month'), '2027-03-30').previous).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
  });

  it('un período terminado se compara completo, también el día en que termina', () => {
    expect(comparisonRanges(periodOf('2026-11-05', 'month'), '2026-12-24')).toEqual({
      current: { from: '2026-11-01', to: '2026-11-30' },
      previous: { from: '2026-10-01', to: '2026-10-31' },
      partial: false,
    });
    expect(comparisonRanges(periodOf('2026-11-05', 'month'), '2026-11-30').partial).toBe(false);
  });
});

describe('nombres', () => {
  it('cortos', () => {
    const short = (g: (typeof TIME_GRAINS)[number]) =>
      periodShortLabel(periodStart('2026-12-24', g), g);
    expect(TIME_GRAINS.map(short)).toEqual([
      '24 dic',
      '21–27 dic',
      'dic 26',
      'nov–dic 26',
      'T4 26',
      'C3 26',
      'S2 26',
      '2026',
    ]);
    expect(periodShortLabel('2026-12-28', 'week')).toBe('28 dic–3 ene');
  });

  it('largos', () => {
    const long = (g: (typeof TIME_GRAINS)[number]) =>
      periodLongLabel(periodStart('2026-12-24', g), g);
    expect(TIME_GRAINS.map(long)).toEqual([
      '24 de diciembre de 2026',
      'Semana del 21 dic al 27 dic 2026',
      'Diciembre 2026',
      'Noviembre–diciembre 2026',
      '4.º trimestre 2026 (oct–dic)',
      '3.º cuatrimestre 2026 (sep–dic)',
      '2.º semestre 2026 (jul–dic)',
      'Año 2026',
    ]);
    expect(selectionLabel({ unit: 'custom', from: '2026-12-01', to: '2027-01-15' })).toBe(
      '1 dic 2026 – 15 ene 2027',
    );
  });
});

describe('en qué partes dividir', () => {
  it('propone una división más fina que el período', () => {
    const grain = (unit: (typeof TIME_GRAINS)[number]) =>
      defaultGrain(periodOf('2026-12-24', unit));
    expect(TIME_GRAINS.map(grain)).toEqual([
      'day',
      'day',
      'week',
      'week',
      'month',
      'month',
      'month',
      'month',
    ]);
    expect(defaultGrain({ unit: 'custom', from: '2020-01-01', to: '2026-12-31' })).toBe('year');
  });

  it('la propuesta siempre está entre las disponibles', () => {
    for (const unit of TIME_GRAINS) {
      for (const day of ['2026-02-10', '2026-12-24', '2028-02-29']) {
        const period = periodOf(day, unit);
        expect(availableGrains(period)).toContain(defaultGrain(period));
      }
    }
  });

  it('un año no ofrece ver 365 días, pero sí de semanas a semestres', () => {
    expect(availableGrains(periodOf('2026-12-24', 'year'))).toEqual([
      'week',
      'month',
      'bimester',
      'quarter',
      'fourmonth',
      'semester',
    ]);
  });
});

describe('isIsoDate', () => {
  it('solo acepta fechas que existen', () => {
    expect(isIsoDate('2026-12-24')).toBe(true);
    for (const bad of ['2026-02-30', '2026-13-01', '24/12/2026', '', null, 20261224]) {
      expect(isIsoDate(bad)).toBe(false);
    }
  });
});
