import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption } from '@flowfinance/shared/schemas';

// El formulario importa las acciones del servidor (base de datos y IA): aquí solo se comprueba lo que dibuja.
vi.mock('@/lib/income/actions', () => ({ createIncomeAction: vi.fn(), editIncomeAction: vi.fn() }));
vi.mock('@/lib/income/classify', () => ({ classifyIncomeType: vi.fn() }));
vi.mock('@/lib/catalogs/actions', () => ({ createCatalogItemQuickAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { IncomeForm } = await import('./income-form');

type Props = Parameters<typeof IncomeForm>[0];
const html = (props: Props) => renderToStaticMarkup(createElement(IncomeForm, props));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const incomeTypes: CatalogOption[] = [
  { id: A, label: 'Ingreso laboral', behavior: 'salary', archived: false },
  { id: B, label: 'Comisiones', behavior: 'business', archived: false },
];
const base: Props = {
  incomeTypes,
  currencies: [{ code: 'USD', name: 'Dólar' }],
  accounts: [{ id: 'c1', name: 'Cuenta Ejemplo', currency: 'USD' }],
  goals: [],
};
const initialValues = {
  id: '33333333-3333-4333-8333-333333333333',
  income_type_id: B,
  source_name: 'Cliente Ejemplo',
  gross_amount: '500',
  net_amount: '500',
  currency: 'USD',
  income_date: '2027-01-15',
  account_id: 'c1',
  is_collected: true,
};

/** El botón de sugerir, con sus atributos. */
function suggestButton(salida: string): string {
  const match = salida.match(/<button[^>]*>✨ Sugerir tipo con IA<\/button>/);
  if (!match) throw new Error('no se dibujó el botón de sugerir');
  return match[0];
}

describe('IncomeForm: sugerencia de tipo de MiCartera', () => {
  it('ofrece sugerir el tipo, pero deshabilitado mientras no haya fuente', () => {
    expect(suggestButton(html(base))).toContain(' disabled=""');
  });

  it('con la fuente escrita (al editar) el botón está disponible', () => {
    expect(suggestButton(html({ ...base, initialValues }))).not.toContain(' disabled=""');
  });

  it('el tipo y la fuente siguen viajando con el nombre de campo de siempre', () => {
    const salida = html({ ...base, initialValues });
    expect(salida).toContain('name="income_type_id"');
    expect(salida).toContain('name="source_name"');
    expect(salida).toContain('value="Cliente Ejemplo"');
  });

  it('al editar deja elegido el tipo que el ingreso ya tiene', () => {
    expect(html({ ...base, initialValues })).toMatch(new RegExp(`<option value="${B}" selected`));
  });

  it('al crear propone el primer tipo y, si es nómina, ofrece el cálculo de deducciones', () => {
    const salida = html(base);
    expect(salida).toMatch(new RegExp(`<option value="${A}" selected`));
    expect(salida).toContain('Calcular deducciones SV');
  });
});

describe('IncomeForm: ISSS, AFP y renta por separado', () => {
  it('al editar un salario muestra lo guardado', () => {
    const salida = html({
      ...base,
      initialValues: { ...initialValues, income_type_id: A, net_amount: '400', deductions: { isss: '15', afp: '36.25', isr: '0' } },
    });
    expect(salida).toMatch(/name="deduction_afp"[^>]*value="36.25"/);
    expect(salida).toContain('Otros descuentos: $48.75');
  });

  it('avisa si los descuentos suman de más, y no los pide en otros tipos de ingreso', () => {
    const deductions = { isss: '200', afp: '', isr: '' };
    expect(html({ ...base, initialValues: { ...initialValues, income_type_id: A, deductions } })).toContain('Suman $200.00 más');
    expect(html({ ...base, initialValues })).not.toContain('deduction_isss');
  });
});
