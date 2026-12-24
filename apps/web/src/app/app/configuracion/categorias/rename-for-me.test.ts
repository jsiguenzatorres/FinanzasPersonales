import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// Las acciones hablan con la base de datos: aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/categories/actions', () => ({
  renameCategoryForMeAction: vi.fn(),
  restoreCategoryNameAction: vi.fn(),
}));

const { RenameForMe } = await import('./rename-for-me');

type Props = Parameters<typeof RenameForMe>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(RenameForMe, props));

const ID = '44444444-4444-4444-8444-444444444444';

describe('RenameForMe', () => {
  it('ofrece renombrar con el nombre actual ya escrito y envía el id de la categoría', () => {
    const salida = html({ id: ID, name: 'Videojuegos / Hobbies', originalName: null });
    expect(salida).toContain('Renombrar');
    expect(salida).toContain('name="category_id"');
    expect(salida).toContain(`value="${ID}"`);
    expect(salida).toContain('name="name"');
    expect(salida).toContain('value="Videojuegos / Hobbies"');
    expect(salida).toContain('maxLength="60"');
  });

  it('avisa que el cambio es solo para el usuario', () => {
    expect(html({ id: ID, name: 'Cine', originalName: null })).toContain('lo ves solo tú');
  });

  it('sin haberla renombrado no ofrece volver al nombre original', () => {
    expect(html({ id: ID, name: 'Cine', originalName: null })).not.toContain('Volver a');
  });

  it('si ya la renombró ofrece volver al nombre original, con un formulario aparte', () => {
    const salida = html({
      id: ID,
      name: 'Juegos y pasatiempos',
      originalName: 'Videojuegos / Hobbies',
    });
    expect(salida).toContain('Volver a «Videojuegos / Hobbies»');
    expect(salida.match(/<form/g)).toHaveLength(2);
  });
});
