import { describe, expect, it } from 'vitest';
import { classifyIncomeInputSchema } from './income';

const base = { source_name: 'Pago de Empresa Ejemplo', amount: 850, currency: 'USD' };

describe('classifyIncomeInputSchema', () => {
  it('acepta la fuente, las notas y el monto, y quita los espacios de los bordes', () => {
    const ok = classifyIncomeInputSchema.safeParse({
      ...base,
      source_name: '  Pago de Empresa Ejemplo ',
      notes: ' quincena ',
    });
    expect(ok.success && ok.data).toEqual({ ...base, notes: 'quincena' });
  });

  it('pide la fuente', () => {
    const r = classifyIncomeInputSchema.safeParse({ ...base, source_name: '   ' });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]?.message).toBe('Escribe la fuente del ingreso');
  });

  it('respeta los límites del ingreso: fuente de 200 y notas de 2000 caracteres', () => {
    expect(
      classifyIncomeInputSchema.safeParse({ ...base, source_name: 'x'.repeat(201) }).success,
    ).toBe(false);
    expect(classifyIncomeInputSchema.safeParse({ ...base, notes: 'x'.repeat(2001) }).success).toBe(
      false,
    );
  });

  it('el monto no puede ser negativo ni infinito, pero puede ser 0 (aún sin capturar)', () => {
    expect(classifyIncomeInputSchema.safeParse({ ...base, amount: 0 }).success).toBe(true);
    expect(classifyIncomeInputSchema.safeParse({ ...base, amount: -1 }).success).toBe(false);
    expect(classifyIncomeInputSchema.safeParse({ ...base, amount: Infinity }).success).toBe(false);
  });

  it('la moneda es un código de 3 letras', () => {
    expect(classifyIncomeInputSchema.safeParse({ ...base, currency: 'dólares' }).success).toBe(
      false,
    );
  });
});
