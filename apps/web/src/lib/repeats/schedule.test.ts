import { describe, expect, it } from 'vitest';
import { readScheduleForm } from './form';
import {
  firstFrom,
  fortnightDays,
  monthlyAmount,
  nextAfter,
  occurrences,
  type RepeatFreq,
} from './schedule';

const run = (from: string, frequency: RepeatFreq, day: number, times: number) => {
  const dates: string[] = [];
  let date = from;
  for (let i = 0; i < times; i++) dates.push((date = nextAfter(date, { frequency, day })));
  return dates;
};

describe('fechas', () => {
  it('un pago del 31 usa el último día de los meses cortos y vuelve al 31', () => {
    expect(run('2027-01-31', 'monthly', 31, 4)).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
    expect(run('2028-01-31', 'monthly', 31, 1)).toEqual(['2028-02-29']);
  });
  it('la quincena cae el 15 y el 30, también en febrero y al cambiar de año', () => {
    expect(run('2026-12-15', 'semimonthly', 15, 5)).toEqual([
      '2026-12-30',
      '2027-01-15',
      '2027-01-30',
      '2027-02-15',
      '2027-02-28',
    ]);
    expect(run('2027-02-28', 'semimonthly', 30, 2)).toEqual(['2027-03-15', '2027-03-30']);
    expect(fortnightDays(31)).toEqual([15, 31]);
    expect(fortnightDays(20)).toEqual([5, 20]);
    expect(fortnightDays(1)).toEqual([1, 16]);
  });
  it('las demás frecuencias avanzan lo suyo', () => {
    expect(run('2026-12-28', 'weekly', 28, 2)).toEqual(['2027-01-04', '2027-01-11']);
    expect(run('2026-12-28', 'biweekly', 28, 1)).toEqual(['2027-01-11']);
    expect(run('2026-11-30', 'quarterly', 30, 2)).toEqual(['2027-02-28', '2027-05-30']);
    expect(run('2028-02-29', 'annual', 29, 4).at(-1)).toBe('2032-02-29');
  });
  it('propone la primera fecha que no ha pasado; hoy sí cuenta', () => {
    const monthly = { frequency: 'monthly', day: 5 } as const;
    expect(firstFrom('2026-09-05', monthly, '2026-12-26')).toBe('2027-01-05');
    expect(firstFrom('2026-11-26', { frequency: 'monthly', day: 26 }, '2026-12-26')).toBe(
      '2026-12-26',
    );
    expect(firstFrom('2026-12-26', { frequency: 'monthly', day: 26 }, '2026-12-26')).toBe(
      '2027-01-26',
    );
  });
  it('lista las veces hasta una fecha, sin pasar de la final', () => {
    const s = { frequency: 'weekly', day: 1 } as const;
    expect(occurrences('2026-12-01', s, '2026-12-22', null)).toHaveLength(4);
    expect(occurrences('2026-12-01', s, '2026-12-22', '2026-12-08')).toHaveLength(2);
    expect(occurrences('2026-12-30', s, '2026-12-22', null)).toEqual([]);
  });
  it('promedia al mes', () => {
    expect(monthlyAmount(300, 'semimonthly')).toBe(600);
    expect(monthlyAmount(120, 'annual')).toBe(10);
  });
});

describe('readScheduleForm', () => {
  const read = (
    fields: Record<string, string>,
    current: Parameters<typeof readScheduleForm>[2] = { from: '2027-01-31' },
    today = '2027-02-01',
  ) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ frequency: 'monthly', ...fields })) fd.set(k, v);
    return readScheduleForm(fd, today, current);
  };
  it('si se acepta la fecha propuesta, sigue siendo del 31; si se cambia, manda la nueva', () => {
    expect(read({ next_run_date: '2027-02-28' })).toMatchObject({
      ok: true,
      input: { schedule: { day: 31 }, auto: true, end: null },
    });
    expect(read({ next_run_date: '2027-02-10', mode: 'ask' })).toMatchObject({
      input: { schedule: { day: 10 }, auto: false },
    });
  });
  it('al editar sin tocar la fecha conserva el día, aunque esté vencida', () => {
    const current = {
      from: '2027-02-28',
      day: 31,
      next: '2027-02-28',
      frequency: 'monthly',
    } as const;
    expect(read({ next_run_date: '2027-02-28' }, current, '2027-03-05')).toMatchObject({
      input: { schedule: { day: 31 } },
    });
    expect(read({ next_run_date: '2027-03-01' }, current, '2027-03-05').ok).toBe(false);
  });
  it('rechaza lo que no sirve', () => {
    expect(read({ next_run_date: '' }).ok).toBe(false);
    expect(read({ next_run_date: '2027-01-15' }).ok).toBe(false);
    expect(read({ next_run_date: '2027-02-28', frequency: 'toString' }).ok).toBe(false);
    expect(read({ next_run_date: '2027-02-28', end_date: '2027-02-01' }).ok).toBe(false);
  });
});
