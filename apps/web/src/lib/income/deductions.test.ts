import { describe, expect, it } from 'vitest';
import { NO_DEDUCTIONS, buildDeductions, deductionFields, readDeductions } from './deductions';

const fields = { isss: '30', afp: '108.75', isr: '124.25' };

describe('descuentos del salario', () => {
  it('guarda cada descuento por separado y lo demás aparte', () => {
    expect(buildDeductions(1500, 1187, fields)).toEqual({
      ok: true,
      deductions: [
        { name: 'ISSS', type: 'isss', amount: 30 },
        { name: 'AFP', type: 'afp', amount: 108.75 },
        { name: 'Renta', type: 'isr', amount: 124.25 },
        { name: 'Otros descuentos', type: 'other', amount: 50 },
      ],
    });
  });

  it('sin otros descuentos no agrega una línea, aunque haya centavos de redondeo', () => {
    const result = buildDeductions(1500, 1237, fields);
    expect(result.ok && result.deductions).toHaveLength(3);
  });

  it('sin nada escrito no inventa un detalle', () => {
    expect(buildDeductions(1500, 1237, NO_DEDUCTIONS)).toEqual({ ok: true });
  });

  it('un cero escrito sí cuenta: ese mes no hubo renta', () => {
    const result = buildDeductions(500, 448.75, { isss: '15', afp: '36.25', isr: '0' });
    expect(result.ok && result.deductions?.at(-1)).toEqual({ name: 'Renta', type: 'isr', amount: 0 });
  });

  it.each([
    [1500, 1300, fields],
    [1500, 1237, { ...fields, isr: '-5' }],
    [1500, 1237, { ...fields, isr: 'x' }],
  ])('rechaza montos que no cuadran (%i, %i)', (gross, net, typed) => {
    expect(buildDeductions(gross, net, typed).ok).toBe(false);
  });

  it('un salario viejo, con un solo monto, se lee como sin detalle', () => {
    const old = [{ name: 'Deducciones SV (ISSS + AFP + ISR)', amount: 263, type: 'other' }];
    expect(readDeductions(old)).toEqual([]);
    expect(readDeductions(null)).toEqual([]);
    expect(deductionFields(old)).toEqual(NO_DEDUCTIONS);
    expect(deductionFields([{ name: 'ISSS', type: 'isss', amount: 30 }])).toEqual({ isss: '30', afp: '', isr: '' });
  });
});
