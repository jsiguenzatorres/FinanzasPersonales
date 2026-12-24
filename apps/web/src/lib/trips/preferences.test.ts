import { describe, expect, it } from 'vitest';
import type { CatalogOption } from '@flowfinance/shared/schemas';
import { selectedPreferenceIds } from './preferences';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const option = (id: string, label: string): CatalogOption => ({
  id,
  label,
  behavior: null,
  archived: false,
});
const options = [option(A, 'Playas'), option(B, 'Museos y cultura'), option(C, 'Senderismo')];

describe('selectedPreferenceIds', () => {
  it('sin itinerario no marca nada', () => {
    expect(selectedPreferenceIds(null, options)).toEqual([]);
  });

  it('un itinerario nuevo marca las preferencias por id', () => {
    expect(
      selectedPreferenceIds({ preferences: ['Playas'], preference_ids: [A, C] }, options),
    ).toEqual([A, C]);
  });

  it('no marca una preferencia que ya no está disponible (oculta o borrada)', () => {
    const sinPlayas = options.filter((o) => o.id !== A);
    expect(selectedPreferenceIds({ preferences: [], preference_ids: [A, B] }, sinPlayas)).toEqual([
      B,
    ]);
  });

  it('un itinerario de antes (códigos como «playas») se reconoce por el nombre sembrado', () => {
    expect(selectedPreferenceIds({ preferences: ['playas', 'museos_cultura'] }, options)).toEqual([
      A,
      B,
    ]);
  });

  it('un valor que no es un código de antes se compara como nombre', () => {
    expect(selectedPreferenceIds({ preferences: ['Senderismo'] }, options)).toEqual([C]);
  });

  it('un código de antes cuya preferencia se renombró u ocultó no marca nada', () => {
    const renombrada = [option(A, 'Costa y arena'), ...options.slice(1)];
    expect(selectedPreferenceIds({ preferences: ['playas'] }, renombrada)).toEqual([]);
  });
});
