import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption } from '@flowfinance/shared/schemas';

// El formulario importa las acciones del servidor (base de datos): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/goals/actions', () => ({ createGoalAction: vi.fn(), editGoalAction: vi.fn() }));
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { GoalForm } = await import('./goal-form');

type Props = Parameters<typeof GoalForm>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(GoalForm, props));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const goalTypes: CatalogOption[] = [
  { id: A, label: 'Ahorro', behavior: 'savings', archived: false },
  { id: B, label: 'Comprar una moto', behavior: 'purchase', archived: true },
];
const initialValues = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Mi meta',
  description: '',
  target_amount: '1000',
  account_id: '',
  target_date: '',
  monthly_contribution: '',
  auto_contribution_pct: '',
  priority: '5',
  status: 'active',
};
const base: Props = { accounts: [], currency: 'USD', spaces: [], goalTypes };

describe('GoalForm: tipo de la meta', () => {
  it('al crear ofrece el selector de tipo, obligatorio', () => {
    const salida = html(base);
    expect(salida).toContain('name="goal_type_id"');
    expect(salida).toContain('required');
    expect(salida).toContain('Comprar una moto (oculto)');
  });

  it('al editar también lo ofrece y deja elegido el tipo que la meta ya tiene, aunque esté oculto', () => {
    const salida = html({ ...base, initialValues: { ...initialValues, goal_type_id: B } });
    expect(salida).toContain('name="goal_type_id"');
    expect(salida).toMatch(new RegExp(`<option value="${B}" selected`));
    expect(salida).not.toContain('Dejar como está');
  });

  it('al editar una meta sin tipo reconocible ofrece «dejar como está», no cambia de tipo solo por guardar', () => {
    const salida = html({ ...base, initialValues: { ...initialValues, goal_type_id: '' } });
    expect(salida).toContain('Dejar como está');
    expect(salida).toMatch(/<option value="" selected/);
  });
});

describe('GoalForm: deuda que sigue la meta', () => {
  const C = '44444444-4444-4444-8444-444444444444';
  const props: Props = {
    ...base,
    goalTypes: [{ id: C, label: 'Pago de deuda', behavior: 'debt_payoff', archived: false }],
    goalDebts: [
      { ref: `debt:${A}`, kind: 'debt', name: 'Crédito Ejemplo', balance: 600, currency: 'USD', href: '', open: true },
    ],
  };

  it('solo se ofrece en metas de pagar deudas', () => {
    expect(html(props)).toContain('Crédito Ejemplo');
    expect(html({ ...props, goalTypes })).not.toContain('name="debt_ref"');
  });

  it('con una deuda elegida no pide moneda, cuenta ni porcentaje, y limita el objetivo a lo que se debía al empezar', () => {
    const salida = html({
      ...props,
      initialValues: { ...initialValues, goal_type_id: C, debt_ref: `debt:${A}`, debt_start_balance: 1000 },
    });
    expect(salida).toContain('max="1000"');
    for (const name of ['currency', 'account_id', 'auto_contribution_pct']) expect(salida).not.toContain(`name="${name}"`);
  });
});
