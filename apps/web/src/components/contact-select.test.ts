import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';

// El selector importa las altas rápidas (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/contacts/actions', () => ({ createContactQuickAction: vi.fn() }));
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
// El enlace «Administrar contactos» pide el router para refrescar al volver.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ContactSelect } = await import('./contact-select');

type Props = Parameters<typeof ContactSelect>[0];
const html = (props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(ContactSelect, {
      role: 'debtor',
      contacts,
      relationships,
      onChange: () => {},
      ...props,
    }),
  );

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const relationships: CatalogOption[] = [
  {
    id: '33333333-3333-4333-8333-333333333333',
    label: 'Hermano/a',
    behavior: null,
    archived: false,
  },
];
const contacts: ContactOption[] = [
  {
    id: A,
    name: 'Persona Ejemplo',
    alias: 'Pepe',
    email: 'persona@ejemplo.com',
    phone: null,
    relationship: 'Hermano/a',
    kind: 'debtor',
    entityType: 'person',
    favorite: true,
  },
  {
    id: B,
    name: 'Otra Persona',
    alias: null,
    email: null,
    phone: null,
    relationship: null,
    kind: 'both',
    entityType: 'person',
    favorite: false,
  },
];

describe('ContactSelect', () => {
  it('envía el id del contacto en contact_id y ofrece escribir a mano primero', () => {
    const salida = html();
    expect(salida).toContain('name="contact_id"');
    expect(salida.indexOf('Escribir los datos a mano')).toBeLessThan(
      salida.indexOf('Persona Ejemplo'),
    );
    expect(salida).toContain(`<option value="${A}"`);
  });

  it('muestra alias, parentesco y estrella de favorito', () => {
    const salida = html();
    expect(salida).toContain('★ Persona Ejemplo (Pepe) · Hermano/a');
    expect(salida).toContain('Otra Persona');
  });

  it('empieza sin elegir a nadie', () => {
    expect(html()).not.toMatch(/<option value="[^"]+" selected/);
  });

  it('con un contacto por defecto, lo muestra elegido (al editar un registro vinculado)', () => {
    const salida = html({ defaultValue: B });
    expect(salida).toContain(`<option value="${B}" selected`);
    expect(salida).not.toContain(`<option value="${A}" selected`);
    expect(salida).not.toContain('<option value="" selected');
  });

  it('con un acreedor usa su propio texto', () => {
    const salida = html({ role: 'creditor' });
    expect(salida).toContain('Acreedor guardado');
    expect(salida).toContain('Escribir el acreedor a mano');
  });

  it('sin contactos lo avisa y manda a Configuración', () => {
    const salida = html({ contacts: [] });
    expect(salida).toContain('Aún no tienes deudores guardados');
    expect(salida).toContain('/app/configuracion/contactos');
  });

  it('ofrece agregar un contacto sin abrir el formulario todavía', () => {
    const salida = html();
    expect(salida).toContain('Agregar contacto');
    expect(salida).not.toContain('Guardar contacto');
  });

  it('ofrece administrar los contactos en otra pestaña', () => {
    const salida = html();
    expect(salida).toContain('Administrar contactos');
    expect(salida).toContain('href="/app/configuracion/contactos"');
    expect(salida).toContain('target="_blank"');
  });
});
