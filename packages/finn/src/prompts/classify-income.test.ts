import { describe, expect, it } from 'vitest';
import {
  buildClassifyIncomePrompt,
  incomeClassificationSchema,
  resolveUserIncomeType,
  userIncomeClassificationSchema,
  type UserIncomeType,
} from './classify-income';

const base = { source_name: 'Pago de Empresa Ejemplo', amount: 850, currency: 'USD' };

const tipos: UserIncomeType[] = [
  { id: 'a', label: 'Ingreso laboral', behavior: 'salary' },
  { id: 'b', label: 'Comisiones', behavior: 'business' },
  { id: 'c', label: 'Otro', behavior: 'other' },
];

describe('buildClassifyIncomePrompt', () => {
  it('sin catálogo del usuario ofrece los 8 tipos internos y pide "type"', () => {
    const prompt = buildClassifyIncomePrompt(base);
    for (const t of [
      'salary',
      'freelance',
      'rental',
      'investment_yield',
      'loan_payment',
      'business',
      'eventual',
      'other',
    ]) {
      expect(prompt).toContain(`- ${t}:`);
    }
    expect(prompt).toContain('{"type": "<tipo>"');
    expect(prompt).not.toContain('type_name');
  });

  it('con catálogo del usuario ofrece sus tipos, también los propios, y pide "type_name"', () => {
    const prompt = buildClassifyIncomePrompt({ ...base, user_types: tipos });
    expect(prompt).toContain('- Ingreso laboral (nómina/sueldo de empresa)');
    expect(prompt).toContain('- Comisiones (ganancia de mi negocio propio)');
    expect(prompt).toContain('{"type_name": "<nombre exacto de la lista>"');
    expect(prompt).not.toContain('- salary:');
  });

  it('un catálogo vacío cae a los tipos internos', () => {
    expect(buildClassifyIncomePrompt({ ...base, user_types: [] })).toContain('- salary:');
  });
});

describe('resolveUserIncomeType', () => {
  it('encuentra el tipo sin importar mayúsculas, acentos ni espacios de más', () => {
    expect(resolveUserIncomeType('  comisiones ', tipos)?.id).toBe('b');
    expect(resolveUserIncomeType('INGRESO LABORAL', tipos)?.id).toBe('a');
  });

  it('devuelve null si el nombre no está en la lista del usuario', () => {
    expect(resolveUserIncomeType('Renta de inmuebles', tipos)).toBeNull();
    expect(resolveUserIncomeType('', tipos)).toBeNull();
  });
});

describe('esquemas de respuesta', () => {
  it('aceptan la respuesta del modelo en cada modo y rechazan una confianza fuera de rango', () => {
    expect(
      incomeClassificationSchema.safeParse({ type: 'salary', confidence: 0.9, reasoning: 'nómina' })
        .success,
    ).toBe(true);
    expect(
      incomeClassificationSchema.safeParse({ type: 'sueldo', confidence: 0.9, reasoning: 'x' })
        .success,
    ).toBe(false);
    expect(
      userIncomeClassificationSchema.safeParse({
        type_name: 'Comisiones',
        confidence: 0.7,
        reasoning: 'x',
      }).success,
    ).toBe(true);
    expect(
      userIncomeClassificationSchema.safeParse({
        type_name: 'Comisiones',
        confidence: 1.4,
        reasoning: 'x',
      }).success,
    ).toBe(false);
  });
});
