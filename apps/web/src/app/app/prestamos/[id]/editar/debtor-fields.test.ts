import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';

// El selector importa las altas rápidas (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/contacts/actions', () => ({ createContactQuickAction: vi.fn() }));
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
// El enlace «Administrar contactos» pide el router para refrescar al volver.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { LoanDebtorFields } = await import('./debtor-fields');

const A = '11111111-1111-4111-8111-111111111111';
const relationships: CatalogOption[] = [];
const contacts: ContactOption[] = [
  {
    id: A,
    name: 'Contacto Ejemplo',
    alias: null,
    email: 'nuevo@ejemplo.com',
    phone: null,
    relationship: 'Hermano/a',
    kind: 'debtor',
    entityType: 'person',
    favorite: false,
  },
];

type Stored = Parameters<typeof LoanDebtorFields>[0]['stored'];
const html = (stored: Partial<Stored> = {}) =>
  renderToStaticMarkup(
    createElement(LoanDebtorFields, {
      contacts,
      relationships,
      stored: {
        contactId: null,
        name: 'Escrito a mano',
        relationship: 'Amigo',
        email: 'mano@ejemplo.com',
        remindersEnabled: true,
        ...stored,
      },
    }),
  );

describe('LoanDebtorFields', () => {
  it('un préstamo escrito a mano deja los datos editables con lo que tenía guardado', () => {
    const salida = html();
    expect(salida).toContain('value="Escrito a mano"');
    expect(salida).toContain('value="Amigo"');
    expect(salida).toContain('value="mano@ejemplo.com"');
    expect(salida).not.toContain('readOnly=""');
    expect(salida).not.toContain('Datos del contacto');
    expect(salida).not.toContain('role="status"');
  });

  it('un préstamo vinculado muestra el contacto elegido y sus datos de solo lectura', () => {
    const salida = html({ contactId: A });
    expect(salida).toContain(`<option value="${A}" selected`);
    expect(salida).toContain('value="Contacto Ejemplo"');
    expect(salida).toContain('value="Hermano/a"');
    expect(salida).toContain('value="nuevo@ejemplo.com"');
    expect(salida).toContain('readOnly=""');
    expect(salida).toContain('Datos del contacto');
  });

  it('avisa antes de guardar cuando el correo del contacto es otro que el del préstamo', () => {
    const salida = html({ contactId: A });
    expect(salida).toContain('role="status"');
    expect(salida).toContain('mano@ejemplo.com');
    expect(salida).toContain('dejará de ver el préstamo en su portal');
  });

  it('no avisa cuando el préstamo ya tiene el mismo correo que el contacto', () => {
    expect(html({ contactId: A, email: 'Nuevo@Ejemplo.com' })).not.toContain('role="status"');
  });

  it('conserva la casilla de recordatorios según lo guardado', () => {
    expect(html()).toMatch(/name="reminders_enabled"[^>]*checked/);
    expect(html({ remindersEnabled: false })).not.toMatch(/name="reminders_enabled"[^>]*checked/);
  });
});
