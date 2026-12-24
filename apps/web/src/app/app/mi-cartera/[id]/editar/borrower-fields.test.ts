import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';

// El selector importa las altas rápidas (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/contacts/actions', () => ({ createContactQuickAction: vi.fn() }));
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
// El enlace «Administrar contactos» pide el router para refrescar al volver.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { BorrowerFields } = await import('./borrower-fields');

const A = '11111111-1111-4111-8111-111111111111';
const relationships: CatalogOption[] = [];
const contacts: ContactOption[] = [
  {
    id: A,
    name: 'Contacto Ejemplo',
    alias: null,
    email: null,
    phone: '7222-2222',
    relationship: null,
    kind: 'debtor',
    entityType: 'person',
    favorite: false,
  },
];

type Stored = Parameters<typeof BorrowerFields>[0]['stored'];
const html = (stored: Partial<Stored> = {}) =>
  renderToStaticMarkup(
    createElement(BorrowerFields, {
      contacts,
      relationships,
      stored: {
        contactId: null,
        name: 'Escrito a mano',
        phone: '7111-1111',
        email: 'mano@ejemplo.com',
        ...stored,
      },
    }),
  );

describe('BorrowerFields', () => {
  it('un préstamo escrito a mano deja los datos editables con lo que tenía guardado', () => {
    const salida = html();
    expect(salida).toContain('value="Escrito a mano"');
    expect(salida).toContain('value="7111-1111"');
    expect(salida).toContain('value="mano@ejemplo.com"');
    expect(salida).not.toContain('readOnly=""');
    expect(salida).not.toContain('role="status"');
  });

  it('un préstamo vinculado muestra el contacto elegido y sus datos de solo lectura', () => {
    const salida = html({ contactId: A });
    expect(salida).toContain(`<option value="${A}" selected`);
    expect(salida).toContain('value="Contacto Ejemplo"');
    expect(salida).toContain('value="7222-2222"');
    expect(salida).toContain('readOnly=""');
    expect(salida).toContain('Datos del contacto');
  });

  it('avisa que el préstamo quedará sin correo cuando el contacto no tiene', () => {
    const salida = html({ contactId: A });
    expect(salida).toContain('role="status"');
    expect(salida).toContain('El contacto no tiene correo');
    expect(salida).toContain('mano@ejemplo.com');
  });

  it('no avisa cuando ninguno de los dos tiene correo', () => {
    expect(html({ contactId: A, email: null })).not.toContain('role="status"');
  });
});
