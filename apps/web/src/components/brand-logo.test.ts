import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandLogo } from './brand-logo';

const html = (props: Parameters<typeof BrandLogo>[0]) => renderToStaticMarkup(createElement(BrandLogo, props));
const cuenta = (texto: string, buscado: string) => texto.split(buscado).length - 1;

describe('BrandLogo', () => {
  it('en "auto" pinta las dos versiones y el CSS muestra una según el tema (claro/oscuro)', () => {
    const salida = html({ variante: 'compacto', fondo: 'auto', className: 'h-6' });
    expect(salida).toContain('/brand/logo-compacto-claro.svg');
    expect(salida).toContain('/brand/logo-compacto-oscuro.svg');
    expect(salida).toContain('dark:hidden'); // la versión para fondo claro se oculta en modo oscuro
    expect(salida).toContain('hidden dark:block'); // la de fondo oscuro solo aparece en modo oscuro
  });

  it('las dos versiones llevan texto alternativo: la oculta con display:none no se anuncia, y la visible siempre tiene nombre', () => {
    const salida = html({ fondo: 'auto' });
    expect(cuenta(salida, 'alt="NovaCashtera"')).toBe(2);
    expect(cuenta(salida, 'alt=""')).toBe(0);
  });

  it('con fondo fijo pinta solo la versión pedida', () => {
    const claro = html({ variante: 'horizontal', fondo: 'claro' });
    expect(claro).toContain('/brand/logo-horizontal-claro.svg');
    expect(claro).not.toContain('oscuro');

    const oscuro = html({ variante: 'horizontal', fondo: 'oscuro' });
    expect(oscuro).toContain('/brand/logo-horizontal-oscuro.svg');
    expect(oscuro).not.toContain('claro');
  });

  it('declara la proporción real del archivo para no mover el diseño al cargar', () => {
    expect(html({ variante: 'compacto', fondo: 'claro' })).toMatch(/width="2032"[^>]*height="310"|height="310"[^>]*width="2032"/);
    expect(html({ variante: 'horizontal', fondo: 'claro' })).toMatch(/width="2033"[^>]*height="348"|height="348"[^>]*width="2033"/);
  });
});
