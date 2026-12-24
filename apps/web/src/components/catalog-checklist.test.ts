import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption } from '@flowfinance/shared/schemas';

// La lista importa el alta rápida (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
// El enlace de administrar pide el router para refrescar al volver.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { CatalogChecklist } = await import('./catalog-checklist');

type Props = Parameters<typeof CatalogChecklist>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(CatalogChecklist, props));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const options: CatalogOption[] = [
  { id: A, label: 'Playas', behavior: null, archived: false },
  { id: B, label: 'Senderismo en volcanes', behavior: null, archived: false },
];
const base: Props = {
  kind: 'trip_preference',
  name: 'preferences',
  label: '¿Qué te gustaría hacer?',
  options,
};

describe('CatalogChecklist', () => {
  it('dibuja una casilla por elemento, con el id como valor y el nombre de campo pedido', () => {
    const salida = html(base);
    expect(salida).toContain('¿Qué te gustaría hacer?');
    expect(salida.match(/type="checkbox"/g)).toHaveLength(2);
    expect(salida).toContain('name="preferences"');
    expect(salida).toContain(`value="${A}"`);
    expect(salida).toContain('Senderismo en volcanes');
  });

  it('deja marcadas solo las elegidas por defecto', () => {
    const salida = html({ ...base, defaultSelected: [B] });
    expect(salida.match(/checked=""/g)).toHaveLength(1);
    expect(salida).toMatch(new RegExp(`value="${B}"[^>]*checked=""|checked=""[^>]*value="${B}"`));
  });

  it('sin elementos avisa en lugar de dibujar casillas', () => {
    const salida = html({ ...base, options: [] });
    expect(salida).not.toContain('type="checkbox"');
    expect(salida).toContain('Aún no tienes preferencias de viaje');
  });

  it('ofrece agregar una preferencia y administrarlas en Configuración', () => {
    const salida = html(base);
    expect(salida).toContain('Agregar preferencia');
    expect(salida).toContain('Administrar preferencias de viaje');
    expect(salida).toContain('/app/configuracion/preferencias-de-viaje');
  });
});
