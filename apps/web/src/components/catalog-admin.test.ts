import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// La pantalla importa acciones de servidor (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/catalogs/actions', () => ({
  createCatalogItemAction: vi.fn(),
  renameCatalogItemAction: vi.fn(),
  setCatalogItemArchivedAction: vi.fn(),
}));

const { CatalogAdmin } = await import('./catalog-admin');

type Props = Parameters<typeof CatalogAdmin>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(CatalogAdmin, props));

const fila = (id: string, label: string, extra: Partial<Props['rows'][number]> = {}) => ({
  id,
  label,
  code: null,
  behavior: null,
  archived_at: null,
  ...extra,
});

describe('CatalogAdmin — bancos', () => {
  const salida = html({
    kind: 'bank',
    rows: [
      fila('a', 'Banco Ejemplo', { code: 'banco_ejemplo' }),
      fila('b', 'Cooperativa Ejemplo'),
      fila('c', 'Banco Viejo', { archived_at: '2026-12-01T00:00:00Z' }),
    ],
  });

  it('lista los activos, distingue predefinidos de propios y separa los ocultos', () => {
    expect(salida).toContain('Banco Ejemplo');
    expect(salida).toContain('Predefinido');
    expect(salida).toContain('Propio');
    expect(salida).toContain('Ocultos (1)');
    expect(salida).toContain('Banco Viejo');
  });

  it('permite agregar, renombrar y ocultar o mostrar', () => {
    expect(salida).toContain('Agregar banco');
    expect(salida).toContain('aria-label="Editar Banco Ejemplo"');
    expect(salida).toContain('aria-label="Ocultar Banco Ejemplo"');
    expect(salida).toContain('aria-label="Mostrar Banco Viejo"');
  });

  it('un banco no pide a qué tipo se parece', () => {
    expect(salida).not.toContain('name="behavior"');
  });
});

describe('CatalogAdmin — tipos de ingreso', () => {
  const salida = html({
    kind: 'income_type',
    rows: [
      fila('a', 'Ingreso laboral', { code: 'salary', behavior: 'salary' }),
      fila('b', 'Comisiones', { behavior: 'business' }),
    ],
  });

  it('al agregar pide en qué valor interno se cuenta', () => {
    expect(salida).toContain('name="behavior"');
    expect(salida).toContain('Se cuenta como');
    expect(salida).toContain('Negocio propio');
  });

  it('cada tipo dice cómo se cuenta', () => {
    expect(salida).toContain('Comisiones');
    expect(salida).toContain('Se cuenta como Negocio propio');
  });
});

describe('CatalogAdmin — vacío', () => {
  it('sin elementos activos invita a agregar uno', () => {
    expect(html({ kind: 'bank', rows: [] })).toContain('No hay elementos activos');
  });
});

describe('CatalogAdmin — catálogos de préstamos', () => {
  it('la modalidad de entrega pide la forma interna y cada una dice cómo funciona', () => {
    const salida = html({
      kind: 'loan_delivery_mode',
      rows: [
        fila('a', 'Efectivo', { code: 'cash', behavior: 'cash' }),
        fila('b', 'Remesadora', { behavior: 'transfer' }),
      ],
    });
    expect(salida).toContain('name="behavior"');
    expect(salida).toContain('Funciona como');
    expect(salida).toContain('Funciona como Transferencia');
    expect(salida).not.toContain('Se cuenta como');
  });

  it('la categoría de destino no pide forma interna', () => {
    const salida = html({
      kind: 'loan_category',
      rows: [fila('a', 'Alimentos', { code: 'alimentos' })],
    });
    expect(salida).not.toContain('name="behavior"');
    expect(salida).toContain('Agregar categoría de destino');
  });
});
