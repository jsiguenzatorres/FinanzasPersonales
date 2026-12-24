import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// El alta rápida importa acciones del servidor y el enlace pide el router: aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/categories/actions', () => ({ createCategoryQuickAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { CategoryQuickAdd } = await import('./category-quick-add');

type Props = Parameters<typeof CategoryQuickAdd>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(CategoryQuickAdd, props));

describe('CategoryQuickAdd', () => {
  it('cerrado, ofrece agregar y administrar las categorías', () => {
    const salida = html({ mode: 'subcategory', groups: [], onCreated: vi.fn() });
    expect(salida).toContain('Agregar categoría');
    expect(salida).toContain('Administrar categorías');
    expect(salida).toContain('href="/app/configuracion/categorias"');
  });

  it('en el presupuesto conserva su propio texto del botón y también ofrece administrar', () => {
    const salida = html({
      mode: 'group',
      triggerLabel: 'Agregar categoría al presupuesto',
      onCreated: vi.fn(),
    });
    expect(salida).toContain('Agregar categoría al presupuesto');
    expect(salida).toContain('href="/app/configuracion/categorias"');
  });

  it('el enlace de administrar se abre en otra pestaña', () => {
    expect(html({ mode: 'subcategory', groups: [], onCreated: vi.fn() })).toContain(
      'target="_blank"',
    );
  });
});
