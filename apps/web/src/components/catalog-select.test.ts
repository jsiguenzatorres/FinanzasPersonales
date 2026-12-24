import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption } from '@flowfinance/shared/schemas';

// El selector importa el alta rápida (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
// El enlace de administrar pide el router para refrescar al volver.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { CatalogSelect } = await import('./catalog-select');

type Props = Parameters<typeof CatalogSelect>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(CatalogSelect, props));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const options: CatalogOption[] = [
  { id: A, label: 'Banco Ejemplo', behavior: null, archived: false },
  { id: B, label: 'Cooperativa Ejemplo', behavior: null, archived: false },
];

describe('CatalogSelect', () => {
  it('envía el id del elemento elegido con el nombre de campo pedido', () => {
    const salida = html({ kind: 'bank', name: 'bank_id', label: 'Banco', options });
    expect(salida).toContain('name="bank_id"');
    expect(salida).toContain(`<option value="${A}"`);
    expect(salida).toContain('Cooperativa Ejemplo');
  });

  it('deja elegido el valor por defecto', () => {
    const salida = html({
      kind: 'bank',
      name: 'bank_id',
      label: 'Banco',
      options,
      defaultValue: B,
    });
    expect(salida).toMatch(new RegExp(`<option value="${B}" selected`));
  });

  it('con «ninguno» ofrece la opción vacía primero y empieza en ella', () => {
    const salida = html({
      kind: 'bank',
      name: 'bank_id',
      label: 'Banco (opcional)',
      options,
      emptyLabel: 'Sin banco',
    });
    expect(salida).toContain('<option value="" selected="">Sin banco</option>');
  });

  it('marca como oculto un elemento archivado que el registro todavía tiene', () => {
    const oculto = [{ ...options[0]!, archived: true }];
    expect(
      html({ kind: 'bank', name: 'bank_id', label: 'Banco', options: oculto, defaultValue: A }),
    ).toContain('Banco Ejemplo (oculto)');
  });

  it('ofrece agregar uno nuevo sin salir del formulario, con el nombre del catálogo', () => {
    expect(html({ kind: 'bank', name: 'bank_id', label: 'Banco', options })).toContain(
      'Agregar banco',
    );
    expect(html({ kind: 'income_type', name: 'income_type_id', label: 'Tipo', options })).toContain(
      'Agregar tipo de ingreso',
    );
  });

  it('ofrece administrar el catálogo en otra pestaña, con el nombre y la ruta de cada uno', () => {
    const casos = [
      ['bank', 'Administrar bancos', '/app/configuracion/bancos'],
      ['income_type', 'Administrar tipos de ingreso', '/app/configuracion/tipos-de-ingreso'],
      [
        'loan_category',
        'Administrar categorías de destino',
        '/app/configuracion/categorias-de-prestamo',
      ],
      [
        'loan_delivery_mode',
        'Administrar modalidades de entrega',
        '/app/configuracion/modalidades-de-entrega',
      ],
      ['relationship', 'Administrar parentescos', '/app/configuracion/parentescos'],
    ] as const;
    for (const [kind, texto, ruta] of casos) {
      const salida = html({ kind, name: 'campo', label: 'Campo', options });
      expect(salida).toContain(texto);
      expect(salida).toContain(`href="${ruta}"`);
      expect(salida).toContain('target="_blank"');
    }
  });

  it('sin opciones avisa y lleva a Configuración', () => {
    const salida = html({ kind: 'bank', name: 'bank_id', label: 'Banco', options: [] });
    expect(salida).toContain('No tienes bancos disponibles');
    expect(salida).toContain('href="/app/configuracion/bancos"');
  });

  it('el alta rápida no mete otro <form> dentro del formulario de la pantalla', () => {
    expect(html({ kind: 'bank', name: 'bank_id', label: 'Banco', options })).not.toContain('<form');
  });
});

describe('CatalogSelect — catálogos de préstamos', () => {
  const modos: CatalogOption[] = [
    { id: A, label: 'Efectivo', behavior: 'cash', archived: false },
    {
      id: B,
      label: 'Retiro de efectivo con tarjeta',
      behavior: 'credit_cash_advance',
      archived: false,
    },
  ];

  it('la modalidad de entrega ofrece agregar una y avisa si no hay', () => {
    expect(
      html({
        kind: 'loan_delivery_mode',
        name: 'delivery_mode_id',
        label: 'Modalidad',
        options: modos,
      }),
    ).toContain('Agregar modalidad de entrega');
    expect(
      html({
        kind: 'loan_delivery_mode',
        name: 'delivery_mode_id',
        label: 'Modalidad',
        options: [],
      }),
    ).toContain('No tienes modalidades de entrega disponibles');
  });

  it('la categoría de destino es opcional: empieza en «Sin categoría» y ofrece agregar', () => {
    const salida = html({
      kind: 'loan_category',
      name: 'category_id',
      label: 'Categoría de destino (opcional)',
      options,
      emptyLabel: 'Sin categoría',
    });
    expect(salida).toContain('<option value="" selected="">Sin categoría</option>');
    expect(salida).toContain('Agregar categoría de destino');
  });
});

describe('CatalogSelect con valor desde la pantalla', () => {
  it('el valor que da la pantalla manda sobre el de por defecto', () => {
    const salida = html({
      kind: 'bank',
      name: 'bank_id',
      label: 'Banco',
      options,
      defaultValue: A,
      value: B,
    });
    expect(salida).toMatch(new RegExp(`<option value="${B}" selected`));
    expect(salida).not.toMatch(new RegExp(`<option value="${A}" selected`));
  });
});
