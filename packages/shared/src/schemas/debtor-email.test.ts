import { describe, it, expect } from 'vitest';
import { familyLoanUpdateSchema } from './family-loan';
import { loanPortfolioUpdateSchema } from './loan-portfolio';
import { portalAccessRequestSchema } from './portal';

const familyBase = { person_name: 'María', reminders_enabled: true };
const portfolioBase = { borrower_name: 'María', reminders_enabled: true };

describe('correo del deudor: se normaliza antes de guardarse', () => {
  it('préstamo familiar: pasa a minúsculas y se recortan los espacios', () => {
    const parsed = familyLoanUpdateSchema.parse({ ...familyBase, person_email: '  Maria@Gmail.COM ' });
    expect(parsed.person_email).toBe('maria@gmail.com');
  });

  it('cartera con interés: pasa a minúsculas y se recortan los espacios', () => {
    const parsed = loanPortfolioUpdateSchema.parse({ ...portfolioBase, borrower_email: '\tMaria@Gmail.com\n' });
    expect(parsed.borrower_email).toBe('maria@gmail.com');
  });

  it('portal: el correo escrito para pedir el enlace se normaliza igual', () => {
    expect(portalAccessRequestSchema.parse({ email: ' Deudor@Test.com ' }).email).toBe('deudor@test.com');
  });

  it('el correo sigue siendo opcional: vacío o ausente se acepta', () => {
    expect(familyLoanUpdateSchema.parse({ ...familyBase, person_email: '' }).person_email).toBe('');
    expect(familyLoanUpdateSchema.parse(familyBase).person_email).toBeUndefined();
    expect(loanPortfolioUpdateSchema.parse({ ...portfolioBase, borrower_email: '' }).borrower_email).toBe('');
  });

  it.each(['no-es-correo', 'a@', '@b.com', 'a b@c.com'])('rechaza el correo inválido %j', (bad) => {
    expect(familyLoanUpdateSchema.safeParse({ ...familyBase, person_email: bad }).success).toBe(false);
    expect(loanPortfolioUpdateSchema.safeParse({ ...portfolioBase, borrower_email: bad }).success).toBe(false);
    expect(portalAccessRequestSchema.safeParse({ email: bad }).success).toBe(false);
  });

  it('respeta el largo máximo ya definido', () => {
    const tooLong = `${'a'.repeat(250)}@b.com`;
    expect(familyLoanUpdateSchema.safeParse({ ...familyBase, person_email: tooLong }).success).toBe(false);
  });
});
