import { textKey } from '@/lib/text-key';
import type { StatementLoan } from './statement';

export interface StatementPerson {
  key: string;
  name: string;
  email: string | null;
  loans: StatementLoan[];
}

const nameKey = (loan: StatementLoan) => textKey('p', loan.person);

/**
 * Reúne los préstamos de cada persona. El correo distingue a las personas: dos con el mismo nombre y distinto correo no
 * se mezclan, porque el estado de cuenta se le entrega a una de ellas. Un préstamo sin correo va con la persona de ese
 * nombre, salvo que haya más de una y no se sepa cuál es.
 */
export function groupByPerson(loans: readonly StatementLoan[]): StatementPerson[] {
  const emailsByName = new Map<string, Set<string>>();
  for (const loan of loans) {
    if (!loan.email) continue;
    const emails = emailsByName.get(nameKey(loan)) ?? new Set();
    emails.add(loan.email);
    emailsByName.set(nameKey(loan), emails);
  }
  const people = new Map<string, StatementPerson>();
  for (const loan of loans) {
    const known = emailsByName.get(nameKey(loan));
    const email = loan.email ?? (known?.size === 1 ? [...known][0]! : null);
    const key = email ? textKey('e', email) : nameKey(loan);
    const person = people.get(key);
    if (person) person.loans.push(loan);
    else people.set(key, { key, name: loan.person, email, loans: [loan] });
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
