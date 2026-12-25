import { describe, expect, it } from 'vitest';
import { periodOf } from '@flowfinance/shared/utils';
import { emptyLabels } from './facts';
import {
  effectiveGrain,
  initialState,
  normalize,
  parseState,
  serializeState,
  toggleFilter,
  usefulDimensions,
  type PanelState,
} from './state';

const today = '2026-12-24';
const parse = (query: string) => parseState(new URLSearchParams(query), today);
const roundTrip = (state: PanelState) => parseState(serializeState(state, today), today);

describe('estado en la dirección', () => {
  it('sin nada elegido la dirección queda limpia', () => {
    expect(serializeState(initialState(today), today).toString()).toBe('');
    expect(parse('')).toEqual(initialState(today));
  });

  it('ida y vuelta conserva todo', () => {
    const state: PanelState = {
      scope: 'all',
      period: periodOf('2025-05-01', 'fourmonth'),
      grain: 'month',
      measure: 'net',
      groupBy: 'payment',
      detailBy: 'category',
      columnBy: 'time',
      filters: { category: ['c1', 'c2'], weekday: ['6'] },
    };
    expect(roundTrip(state)).toEqual(state);
    const custom = {
      ...state,
      period: { unit: 'custom' as const, from: '2026-11-15', to: '2026-12-15' },
    };
    expect(roundTrip(custom)).toEqual(custom);
  });

  it('el período en curso se guarda sin fecha y avanza con el calendario', () => {
    const query = serializeState(
      { ...initialState(today), period: periodOf(today, 'year') },
      today,
    );
    expect(query.toString()).toBe('p=year');
    expect(parseState(query, '2027-01-05').period.from).toBe('2027-01-01');
  });

  it('ignora lo que no entiende', () => {
    expect(parse('p=siglo~x&d=nada&m=oro&g=time&g2=foo&c=&f.category=&f.otra=1')).toEqual(
      initialState(today),
    );
    expect(parse('p=custom~2026-12-20~2026-12-01').period).toEqual(initialState(today).period);
    expect(parse('p=month~2026-99-99').period).toEqual(initialState(today).period);
  });
});

describe('pantallas con otro inicio', () => {
  const base: PanelState = {
    ...initialState(today),
    scope: 'all',
    groupBy: 'payment',
    detailBy: 'category',
  };
  const trip = (state: PanelState) => parseState(serializeState(state, today, base), today, base);

  it('se abre con sus dos niveles y la dirección queda limpia', () => {
    expect(parseState(new URLSearchParams('ver=resumen'), today, base)).toEqual(base);
    expect(serializeState(base, today, base).toString()).toBe('');
  });

  it('invertir o quitar el segundo nivel se conserva', () => {
    const swapped: PanelState = { ...base, groupBy: 'category', detailBy: 'payment' };
    expect(trip(swapped)).toEqual(swapped);
    expect(trip({ ...base, detailBy: null })).toEqual({ ...base, detailBy: null });
  });
});

describe('variables que se ofrecen', () => {
  const names = { single: 'Un solo pago' };
  it('la forma de pago solo aparece si hay compras en cuotas', () => {
    const labels = emptyLabels();
    expect(usefulDimensions({ ...labels, terms: names }, 'all')).not.toContain('terms');
    expect(
      usefulDimensions({ ...labels, terms: { ...names, zero_rate: 'Cuotas a tasa cero' } }, 'all'),
    ).toContain('terms');
  });
});

describe('reglas', () => {
  it('una variable no se repite en filas y columnas', () => {
    const base = initialState(today);
    expect(normalize({ ...base, detailBy: 'category' }).detailBy).toBeNull();
    expect(normalize({ ...base, detailBy: 'time', columnBy: 'time' })).toMatchObject({
      detailBy: 'time',
      columnBy: null,
    });
  });

  it('si la división elegida no cabe en el período, usa la que conviene', () => {
    const month = { ...initialState(today), grain: 'quarter' as const };
    expect(effectiveGrain(month)).toBe('week');
    expect(effectiveGrain({ ...month, period: periodOf(today, 'year') })).toBe('quarter');
  });

  it('toggleFilter agrega y quita; al quedar vacío, la variable desaparece', () => {
    const one = toggleFilter({}, 'category', 'c1');
    expect(toggleFilter(one, 'category', 'c2')).toEqual({ category: ['c1', 'c2'] });
    expect(toggleFilter(one, 'category', 'c1')).toEqual({});
  });
});
