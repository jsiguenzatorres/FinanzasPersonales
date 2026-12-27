import { describe, expect, it } from 'vitest';
import { familyLoanMessage, interestLoanMessage, whatsappNumber, whatsappUrl } from './whatsapp';

describe('whatsappNumber', () => {
  it('completa el código de El Salvador en un número local', () => {
    expect(whatsappNumber('0000-0000')).toBe('50300000000');
    expect(whatsappNumber(' 0000 0000 ', null)).toBe('50300000000');
  });
  it('respeta el código de país que ya trae', () => {
    expect(whatsappNumber('+503 0000-0000')).toBe('50300000000');
    expect(whatsappNumber('50300000000')).toBe('50300000000');
    expect(whatsappNumber('00 1 (555) 000-0000')).toBe('15550000000');
  });
  it('sin certeza de a quién escribir, no inventa', () => {
    for (const phone of [null, '', '123', '555 000 0000', 'no tiene']) {
      expect(whatsappNumber(phone)).toBeNull();
    }
    expect(whatsappNumber('0000-0000', 'MX')).toBeNull();
  });
});

it('el enlace lleva el mensaje codificado, con número o sin él', () => {
  expect(whatsappUrl('¿Qué tal? 5 & 6', '50300000000')).toBe(
    'https://wa.me/50300000000?text=%C2%BFQu%C3%A9%20tal%3F%205%20%26%206',
  );
  expect(whatsappUrl('Hola', null)).toBe('https://wa.me/?text=Hola');
});

describe('familyLoanMessage', () => {
  const loan = {
    name: 'Persona Ejemplo',
    balance: 50,
    currency: 'USD',
    dueDate: null as string | null,
    today: '2026-12-26',
  };
  it('sin fecha pregunta cuándo', () => {
    const text = familyLoanMessage(loan);
    expect(text).toMatch(/^Hola Persona, /);
    expect(text).toContain('$50.00');
    expect(text).toContain('¿Cuándo');
  });
  it('distingue por venir, hoy y vencido', () => {
    expect(familyLoanMessage({ ...loan, dueDate: '2027-01-05' })).toContain(
      'es el 5 de enero de 2027',
    );
    expect(familyLoanMessage({ ...loan, dueDate: '2026-12-26' })).toContain('es hoy');
    expect(familyLoanMessage({ ...loan, dueDate: '2026-12-01' })).toContain(
      'era el 1 de diciembre de 2026',
    );
  });
  it('conserva el trato', () => {
    expect(familyLoanMessage({ ...loan, name: 'Don Luis' })).toMatch(/^Hola Don Luis, /);
  });
});

describe('interestLoanMessage', () => {
  const cuota = (n: number, date: string) => ({
    installment_number: n,
    scheduled_date: date,
    payment: 52.55,
  });
  const base = { name: 'Deudor Ejemplo', currency: 'USD', total: 6, today: '2026-12-26' };

  it('recuerda la próxima cuota', () => {
    const unpaid = [cuota(2, '2027-01-05'), cuota(3, '2027-02-05')];
    expect(interestLoanMessage({ ...base, unpaid })).toContain(
      'la cuota 2 de 6, por $52.55, vence el 5 de enero de 2027',
    );
  });
  it('con una vencida la nombra; con varias las suma', () => {
    const one = [cuota(2, '2026-12-05'), cuota(3, '2027-01-05')];
    expect(interestLoanMessage({ ...base, unpaid: one })).toContain(
      'la cuota 2 de 6, por $52.55, venció el 5 de diciembre de 2026',
    );
    const two = [cuota(2, '2026-11-05'), cuota(3, '2026-12-05'), cuota(4, '2027-01-05')];
    expect(interestLoanMessage({ ...base, unpaid: two })).toContain(
      '2 cuotas vencidas que suman $105.10',
    );
  });
  it('sin cuotas por cobrar no hay mensaje', () => {
    expect(interestLoanMessage({ ...base, unpaid: [] })).toBeNull();
  });
});
