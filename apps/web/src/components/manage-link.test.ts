import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// El enlace pide el router para refrescar al volver; aquí solo se comprueba lo que dibuja.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ManageLink } = await import('./manage-link');

const html = (href: string, label: string) =>
  renderToStaticMarkup(createElement(ManageLink, { href, label }));

describe('ManageLink', () => {
  it('lleva a la pantalla de Configuración indicada, con el texto pedido', () => {
    const salida = html('/app/configuracion/categorias', 'Administrar categorías');
    expect(salida).toContain('href="/app/configuracion/categorias"');
    expect(salida).toContain('Administrar categorías');
  });

  it('se abre en otra pestaña, para no perder lo que el usuario llevaba escrito en el formulario', () => {
    const salida = html('/app/configuracion/bancos', 'Administrar bancos');
    expect(salida).toContain('target="_blank"');
    expect(salida).toContain('rel="noopener"');
  });

  it('avisa a quien usa lector de pantalla que se abre en otra pestaña', () => {
    expect(html('/app/configuracion/bancos', 'Administrar bancos')).toContain(
      'se abre en otra pestaña',
    );
  });
});
