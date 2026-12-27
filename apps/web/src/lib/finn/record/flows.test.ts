import { describe, expect, it } from 'vitest';
import {
  debtCreateSchema,
  incomeCreateSchema,
  familyLoanCreateSchema,
  familyLoanPaymentCreateSchema,
  loanPortfolioCreateSchema,
} from '@flowfinance/shared/schemas';
import {
  applyAnswer,
  blockedReason,
  checkAnswer,
  missingRequired,
  nextStep,
  parseAmount,
  startAnswers,
  stepsFor,
  toFields,
  type Answers,
  type RecordData,
  type RecordKind,
} from './flows';
import { answersFromParsed, matchOne } from './match';
import { savedPath, saveOutcome } from './result';

const uid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;

const data: RecordData = {
  today: '2026-12-26',
  currency: 'USD',
  accounts: [
    { id: uid(1), name: 'Ahorro Banco Ejemplo', currency: 'USD' },
    { id: uid(2), name: 'Efectivo', currency: 'USD' },
  ],
  cards: [
    { id: uid(3), label: 'Banco Ejemplo Oro', currency: 'USD', type: 'credit', cutDay: 15 },
    { id: uid(4), label: 'Otro Banco Débito', currency: 'USD', type: 'debit', cutDay: null },
  ],
  categories: [{ id: uid(5), name: 'Supermercado' }],
  contacts: [{ id: uid(6), name: 'Persona Ejemplo', email: null, phone: null }],
  relationships: ['Hermano'],
  deliveryModes: [
    { id: uid(7), label: 'Efectivo', behavior: 'cash' },
    { id: uid(8), label: 'Compra con mi tarjeta', behavior: 'credit_purchase' },
  ],
  loanCategories: [],
  familyLoans: [{ id: uid(9), person: 'Persona Ejemplo', balance: 100, currency: 'USD' }],
  interestLoans: [
    {
      id: uid(10),
      borrower: 'Deudor Ejemplo',
      currency: 'USD',
      number: 2,
      amount: 52.5,
      due: '2026-12-30',
    },
  ],
  debts: [{ id: uid(11), name: 'Crédito Cooperativa', balance: 900, currency: 'USD' }],
  interestLoansLocked: false,
  incomeTypes: [
    { id: uid(12), label: 'Ingreso laboral', behavior: 'salary' },
    { id: uid(13), label: 'Freelance', behavior: 'freelance' },
  ],
  debtTypes: [{ id: uid(14), label: 'Préstamo personal' }],
  creditors: [{ id: uid(15), name: 'Cooperativa Ejemplo' }],
};

/** Contesta en orden, como en la pantalla; lo que no está en `replies` se salta. */
function fill(
  kind: RecordKind,
  replies: Record<string, string>,
): { answers: Answers; asked: string[] } {
  let answers = startAnswers(kind, data);
  const asked: string[] = [];
  for (let step = nextStep(kind, answers, data); step; step = nextStep(kind, answers, data)) {
    asked.push(step.key);
    const checked = checkAnswer(kind, step, replies[step.key] ?? '', answers, data);
    if (!checked.ok) throw new Error(`${step.key}: ${checked.error}`);
    answers = applyAnswer(kind, answers, step.key, checked.value, data);
  }
  return { answers, asked };
}

describe('preguntas', () => {
  it('pide primero lo indispensable y luego lo opcional', () => {
    const { asked } = fill('expense', { amount: '12', pay: `account:${uid(1)}` });
    expect(asked).toEqual(['amount', 'pay', 'category_id', 'merchant_name', 'notes']);
  });

  it('las cuotas solo se ofrecen con tarjeta de crédito, y entonces pide el interés', () => {
    const credit = fill('expense', {
      amount: '300',
      pay: `card:${uid(3)}`,
      installments_count: '6',
      interest_rate_annual: '0',
    });
    expect(credit.asked).toContain('interest_rate_annual');
    expect(toFields('expense', credit.answers, data)).toMatchObject({
      payment_method: 'card',
      card_id: uid(3),
      installments_enabled: 'on',
      installments_count: '6',
      installments_kind: 'free',
    });

    const debit = fill('expense', { amount: '3', pay: `card:${uid(4)}` });
    expect(debit.asked).not.toContain('installments_count');
  });

  it('a una persona nueva ofrece guardarla y pide su correo para los recordatorios', () => {
    const base = { person: 'Nombre Nuevo', amount: '50', delivery_mode_id: uid(7), origin: uid(2) };
    const saved = fill('family_loan', {
      ...base,
      save_contact: 'person',
      relationship: 'Hermano',
      email: ' Nuevo@Ejemplo.com ',
    });
    expect(saved.asked.slice(4, 7)).toEqual(['save_contact', 'relationship', 'email']);
    expect(toFields('family_loan', saved.answers, data)).toMatchObject({
      save_contact: 'on',
      relationship: 'Hermano',
      person_email: 'nuevo@ejemplo.com',
      reminders_enabled: 'on',
    });

    // Sin guardarla y sin correo, no se guarda ni se le avisa.
    const skipped = toFields(
      'family_loan',
      fill('family_loan', { ...base, save_contact: 'no' }).answers,
      data,
    );
    expect(skipped).not.toHaveProperty('save_contact');
    expect(skipped).not.toHaveProperty('reminders_enabled');
  });

  it('escribir el nombre completo de un contacto lo elige, sin preguntar si se guarda', () => {
    const { answers, asked } = fill('family_loan', {
      person: 'persona ejemplo',
      amount: '50',
      delivery_mode_id: uid(7),
      origin: uid(2),
    });
    expect(answers.person).toBe(`contact:${uid(6)}`);
    expect(asked).not.toContain('save_contact');
    expect(asked).not.toContain('email');
  });

  it('con un contacto que tiene correo pregunta si le manda los recordatorios', () => {
    const withEmail: RecordData = {
      ...data,
      contacts: [{ ...data.contacts[0]!, email: 'persona@ejemplo.com' }],
    };
    const person = `contact:${uid(6)}`;
    for (const kind of ['family_loan', 'interest_loan'] as const) {
      const step = stepsFor(kind, { person }, withEmail).find((s) => s.key === 'reminders');
      expect(step?.question).toContain('persona@ejemplo.com');
      expect(stepsFor(kind, { person }, data).some((s) => s.key === 'reminders')).toBe(false);

      const sent = (reminders: string) => toFields(kind, { person, reminders }, withEmail);
      expect(sent('yes')).toMatchObject({ contact_id: uid(6), reminders_enabled: 'on' });
      expect(sent('no')).not.toHaveProperty('reminders_enabled');
      expect(sent('')).not.toHaveProperty('reminders_enabled');
    }
    expect(
      applyAnswer('family_loan', { person, reminders: 'yes' }, 'person', 'Otra Persona', data),
    ).toEqual({ person: 'Otra Persona' });
  });

  it('cambiar de persona olvida lo que se dijo de la anterior', () => {
    const before = {
      person: 'Nombre Nuevo',
      save_contact: 'person',
      relationship: 'Hermano',
      email: 'nuevo@ejemplo.com',
    };
    expect(applyAnswer('family_loan', before, 'person', 'Otra Persona', data)).toEqual({
      person: 'Otra Persona',
    });
    expect(applyAnswer('family_loan', before, 'person', 'Nombre Nuevo', data)).toEqual(before);
  });

  it('en una deuda pregunta si el acreedor es persona o institución', () => {
    const { answers, asked } = fill('new_debt', {
      person: 'Banco Nuevo',
      original_amount: '100',
      liability_type_id: uid(14),
      interest_rate_annual: '0',
      save_contact: 'institution',
    });
    expect(asked).not.toContain('email');
    expect(toFields('new_debt', answers, data)).toMatchObject({
      creditor: 'Banco Nuevo',
      save_contact: 'on',
      contact_entity_type: 'institution',
    });
  });

  it('en el préstamo, la modalidad decide si pregunta tarjeta o cuenta', () => {
    const cash = fill('family_loan', {
      person: 'Nombre Nuevo',
      amount: '50',
      delivery_mode_id: uid(7),
      origin: uid(2),
    });
    expect(cash.asked.slice(0, 4)).toEqual(['person', 'amount', 'delivery_mode_id', 'origin']);
    const fields = toFields('family_loan', cash.answers, data);
    expect(fields).toMatchObject({
      person_name: 'Nombre Nuevo',
      origin_account_id: uid(2),
      delivery_method: 'cash',
    });
    expect(
      familyLoanCreateSchema.safeParse({ ...fields, original_amount: 50, reminders_enabled: false })
        .success,
    ).toBe(true);

    let answers = applyAnswer('family_loan', cash.answers, 'delivery_mode_id', uid(8), data);
    expect(nextStep('family_loan', answers, data)?.key).toBe('origin');
    answers = applyAnswer('family_loan', answers, 'origin', uid(3), data);
    expect(toFields('family_loan', answers, data)).toMatchObject({
      origin_card_id: uid(3),
      delivery_method: 'credit_purchase',
    });
  });

  it('el abono no pasa del saldo y sus campos los acepta la pantalla', () => {
    const answers = applyAnswer(
      'family_payment',
      startAnswers('family_payment', data),
      'loan_id',
      uid(9),
      data,
    );
    const amount = stepsFor('family_payment', answers, data).find((s) => s.key === 'amount')!;
    expect(checkAnswer('family_payment', amount, '150', answers, data).ok).toBe(false);
    const done = fill('family_payment', {
      loan_id: uid(9),
      amount: '40',
      destination_account_id: uid(1),
    });
    const fields = toFields('family_payment', done.answers, data);
    expect(
      familyLoanPaymentCreateSchema.safeParse({ ...fields, amount: Number(fields.amount) }).success,
    ).toBe(true);
  });

  it('el préstamo con interés arma lo que pide su pantalla', () => {
    const { answers } = fill('interest_loan', {
      person: `contact:${uid(6)}`,
      principal: '1,000',
      interest_rate_monthly: '3',
      term_months: '12',
      interest_type: 'compound',
      payment_day: '5',
    });
    const fields = toFields('interest_loan', answers, data);
    expect(fields.contact_id).toBe(uid(6));
    const parsed = loanPortfolioCreateSchema.safeParse({
      ...fields,
      borrower_name: 'Persona Ejemplo',
      principal: Number(fields.principal),
      interest_rate_monthly: Number(fields.interest_rate_monthly),
      term_months: Number(fields.term_months),
      payment_day: Number(fields.payment_day),
      reminders_enabled: false,
    });
    expect(parsed.success).toBe(true);
  });

  it('la cuota se cobra completa, con el monto de la tabla', () => {
    const { answers, asked } = fill('interest_payment', { loan_id: uid(10) });
    expect(asked).toEqual(['loan_id', 'notes']);
    expect(toFields('interest_payment', answers, data)).toMatchObject({
      amount: '52.5',
      payment_date: '2026-12-26',
    });
  });

  it('no deja empezar lo que no se puede guardar', () => {
    expect(blockedReason('interest_loan', { ...data, interestLoansLocked: true })).toContain(
      'Plus',
    );
    expect(blockedReason('debt_payment', { ...data, debts: [] })).toBeTruthy();
    expect(blockedReason('expense', data)).toBeNull();
    expect(missingRequired('expense', {}, data).map((s) => s.key)).toEqual([
      'amount',
      'pay',
      'transaction_date',
    ]);
  });

  it.each([
    ['12', 12],
    ['$1,250.50', 1250.5],
    ['12,50', 12.5],
    ['doce', null],
    ['1.2.3', null],
  ])('monto %s', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });
});

describe('lo que entendió la IA', () => {
  it('cruza los nombres con los del usuario y solo pregunta lo que falta', () => {
    const { kind, answers } = answersFromParsed(
      {
        kind: 'expense',
        amount: 12.5,
        source_type: 'account',
        source_name: 'banco ejemplo',
        category: 'supermercado',
        date: '2026-12-25',
      },
      data,
    );
    expect(kind).toBe('expense');
    expect(answers).toMatchObject({
      amount: '12.5',
      pay: `account:${uid(1)}`,
      category_id: uid(5),
      transaction_date: '2026-12-25',
    });
    expect(nextStep(kind, answers, data)?.key).toBe('merchant_name');
  });

  it('un pago de alguien que solo tiene préstamo con interés es una cuota', () => {
    const { kind, answers } = answersFromParsed(
      { kind: 'family_payment', person: 'Deudor Ejemplo' },
      data,
    );
    expect(kind).toBe('interest_payment');
    expect(answers.loan_id).toBe(uid(10));
  });

  it('con interés mensual es un préstamo con interés', () => {
    const { kind, answers } = answersFromParsed(
      { kind: 'family_loan', person: 'Marta', amount: 300, monthly_rate: 2, months: 6 },
      data,
    );
    expect(kind).toBe('interest_loan');
    expect(answers).toMatchObject({
      principal: '300',
      interest_rate_monthly: '2',
      term_months: '6',
    });
  });

  it('descarta lo que no coincide o no es válido', () => {
    const { answers } = answersFromParsed(
      { kind: 'family_payment', person: 'Persona Ejemplo', amount: 500 },
      data,
    );
    expect(answers.loan_id).toBe(uid(9));
    expect(answers.amount).toBeUndefined();
    expect(matchOne('banco', data.cards, (c) => c.label)).toBeNull();
  });
});

describe('resultado de guardar', () => {
  it('lee de la redirección de la pantalla si se guardó o qué falló', () => {
    expect(saveOutcome('/app/gastos')).toEqual({ type: 'saved' });
    expect(saveOutcome('/app/gastos/nuevo?error=Algo%20fall%C3%B3')).toEqual({
      type: 'error',
      error: 'Algo falló',
    });
    expect(saveOutcome(null).type).toBe('error');
    expect(saveOutcome('/login')).toEqual({ type: 'login', path: '/login' });
    expect(savedPath('expense', 8)).toBe('/app/finn?modo=registrar&hecho=expense&n=8');
  });
});

describe('ingresos y deudas nuevas', () => {
  const numbers = (fields: Record<string, string>, ...names: string[]) => ({
    ...fields,
    ...Object.fromEntries(names.filter((n) => fields[n]).map((n) => [n, Number(fields[n])])),
  });

  it('un ingreso queda como lo pide la pantalla de Ingresos', () => {
    const { answers, asked } = fill('income', {
      amount: '850',
      income_type_id: uid(12),
      source_name: 'Empresa Ejemplo',
      account_id: uid(1),
      gross_amount: '1000',
    });
    expect(asked).toEqual([
      'amount',
      'income_type_id',
      'source_name',
      'account_id',
      'gross_amount',
      'notes',
    ]);
    const fields = toFields('income', answers, data);
    expect(fields).toMatchObject({
      net_amount: '850',
      gross_amount: '1000',
      is_collected: 'on',
      currency: 'USD',
    });
    const parsed = incomeCreateSchema.safeParse({
      ...numbers(fields, 'net_amount', 'gross_amount'),
      type: 'salary',
      is_collected: true,
    });
    expect(parsed.error?.issues).toBeUndefined();
  });

  it('solo el salario pregunta el monto antes de descuentos, y no puede ser menor', () => {
    const answers = { amount: '850', income_type_id: uid(13), gross_amount: '900' };
    expect(stepsFor('income', answers, data).map((s) => s.key)).not.toContain('gross_amount');
    expect(toFields('income', answers, data).gross_amount).toBe('850');
    const salary = { amount: '850', income_type_id: uid(12) };
    const step = stepsFor('income', salary, data).find((s) => s.key === 'gross_amount')!;
    expect(checkAnswer('income', step, '800', salary, data).ok).toBe(false);
    expect(
      applyAnswer('income', { ...salary, gross_amount: '900' }, 'amount', '950', data).gross_amount,
    ).toBeUndefined();
  });

  it('una deuda nueva queda completa con lo indispensable', () => {
    const { answers } = fill('new_debt', {
      person: `contact:${uid(15)}`,
      original_amount: '1200',
      liability_type_id: uid(14),
      interest_rate_annual: '0',
    });
    const fields = toFields('new_debt', answers, data);
    expect(fields).toMatchObject({
      contact_id: uid(15),
      creditor: 'Cooperativa Ejemplo',
      name: 'Préstamo personal Cooperativa Ejemplo',
      current_balance: '1200',
      interest_rate_annual: '0',
      start_date: '2026-12-26',
    });
    expect(fields.next_payment_amount).toBeUndefined();
    const parsed = debtCreateSchema.safeParse({
      ...numbers(fields, 'original_amount', 'current_balance', 'interest_rate_annual'),
      type: 'personal_loan',
    });
    expect(parsed.error?.issues).toBeUndefined();
  });

  it('de una frase toma lo que ya se dijo', () => {
    const { kind, answers } = answersFromParsed(
      {
        kind: 'new_debt',
        person: 'cooperativa ejemplo',
        amount: 600,
        monthly_rate: 2,
        monthly_payment: 55,
        months: 12,
      },
      data,
    );
    expect(kind).toBe('new_debt');
    expect(answers).toMatchObject({
      person: `contact:${uid(15)}`,
      original_amount: '600',
      interest_rate_annual: '24',
      monthly_payment: '55',
      term_months: '12',
    });
    expect(missingRequired(kind, answers, data).map((s) => s.key)).toEqual(['liability_type_id']);
  });
});

describe('algo que se repite', () => {
  it.each([
    ['expense', 'gasto'],
    ['income', 'ingreso'],
  ] as const)('un %s con frecuencia es algo que se repite', (said, movement) => {
    const result = answersFromParsed({ kind: said, amount: 60, frequency: 'quarterly' }, data);
    expect(result.kind).toBe('repeat');
    expect(result.answers).toMatchObject({ movement, amount: '60', frequency: 'quarterly' });
  });

  it('no supone la fecha y pide lo indispensable', () => {
    const answers = startAnswers('repeat', data);
    expect(answers).toEqual({});
    expect(missingRequired('repeat', answers, data).map((s) => s.key)).toEqual([
      'movement',
      'name',
      'amount',
      'frequency',
      'mode',
      'next_run_date',
    ]);
  });

  it('no acepta una próxima fecha que ya pasó', () => {
    const step = stepsFor('repeat', {}, data).at(-1)!;
    expect(checkAnswer('repeat', step, '2026-12-25', {}, data).ok).toBe(false);
    expect(checkAnswer('repeat', step, '2026-12-26', {}, data).ok).toBe(true);
  });

  it('manda los campos de un gasto pagado con tarjeta', () => {
    const { answers } = fill('repeat', {
      movement: 'gasto',
      name: 'Internet',
      amount: '35',
      frequency: 'monthly',
      pay: `card:${uid(3)}`,
      mode: 'ask',
      next_run_date: '2027-01-05',
    });
    expect(toFields('repeat', answers, data)).toMatchObject({
      movement: 'gasto',
      name: 'Internet',
      amount: '35',
      frequency: 'monthly',
      payment_method: 'card',
      card_id: uid(3),
      mode: 'ask',
      next_run_date: '2027-01-05',
      currency: 'USD',
    });
  });

  it('entiende la frase de la IA y al cambiar de gasto a ingreso olvida con qué se pagaba', () => {
    const { answers } = answersFromParsed(
      {
        kind: 'repeat',
        flow: 'expense',
        merchant: 'Alquiler',
        amount: 300,
        frequency: 'monthly',
        source_name: 'Efectivo',
        date: '2027-01-05',
      },
      data,
    );
    expect(answers).toMatchObject({
      movement: 'gasto',
      name: 'Alquiler',
      amount: '300',
      frequency: 'monthly',
      pay: `account:${uid(2)}`,
      next_run_date: '2027-01-05',
    });
    expect(applyAnswer('repeat', answers, 'movement', 'ingreso', data).pay).toBeUndefined();
  });
});
