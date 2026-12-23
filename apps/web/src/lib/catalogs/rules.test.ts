import { describe, expect, it } from 'vitest';
import { hasDuplicateLabel, normalizeLabel, selectableOptions, type CatalogRow } from './rules';

const fila = (id: string, label: string, extra: Partial<CatalogRow> = {}): CatalogRow => ({
  id,
  label,
  code: null,
  behavior: null,
  archived_at: null,
  ...extra,
});

describe('normalizeLabel', () => {
  it('ignora mayúsculas, acentos y espacios de más', () => {
    expect(normalizeLabel('  Crédito   Hipotecario ')).toBe('credito hipotecario');
    expect(normalizeLabel('CRÉDITO HIPOTECARIO')).toBe(normalizeLabel('credito hipotecario'));
  });
});

describe('hasDuplicateLabel', () => {
  const items = [
    fila('a', 'Banco Ejemplo'),
    fila('b', 'Cooperativa Ejemplo', { archived_at: '2026-12-01T00:00:00Z' }),
  ];

  it('detecta el mismo nombre aunque cambien mayúsculas, acentos o espacios', () => {
    expect(hasDuplicateLabel(items, ' banco   ejemplo ')).toBe(true);
    expect(hasDuplicateLabel(items, 'Banco Ejémplo')).toBe(true);
  });

  it('un nombre distinto no es duplicado', () => {
    expect(hasDuplicateLabel(items, 'Banco Ejemplo 2')).toBe(false);
  });

  it('el nombre de un elemento oculto se puede reutilizar', () => {
    expect(hasDuplicateLabel(items, 'Cooperativa Ejemplo')).toBe(false);
  });

  it('renombrar un elemento a su mismo nombre (con otra mayúscula) no choca consigo mismo', () => {
    expect(hasDuplicateLabel(items, 'BANCO EJEMPLO', 'a')).toBe(false);
    expect(hasDuplicateLabel(items, 'BANCO EJEMPLO', 'otro')).toBe(true);
  });

  it('un nombre vacío no cuenta como duplicado (lo rechaza la validación aparte)', () => {
    expect(hasDuplicateLabel(items, '   ')).toBe(false);
  });
});

describe('selectableOptions', () => {
  const rows = [
    fila('a', 'Banco Ejemplo'),
    fila('b', 'Cooperativa Ejemplo', { archived_at: '2026-12-01T00:00:00Z' }),
    fila('c', 'Otro'),
  ];

  it('ofrece solo los activos y respeta el orden recibido', () => {
    expect(selectableOptions(rows).map((o) => o.id)).toEqual(['a', 'c']);
  });

  it('conserva el elemento oculto que el registro ya tiene, marcado como oculto', () => {
    const options = selectableOptions(rows, 'b');
    expect(options.map((o) => o.id)).toEqual(['a', 'b', 'c']);
    expect(options.find((o) => o.id === 'b')?.archived).toBe(true);
    expect(options.find((o) => o.id === 'a')?.archived).toBe(false);
  });
});
