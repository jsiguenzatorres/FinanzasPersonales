import type { RecordKind } from '@flowfinance/finn/prompts/parse-record';
import { normalizedEmailSchema } from '@flowfinance/shared/schemas';
import { proposedFirstBillingDate } from '@flowfinance/shared/utils';
import { normalizeLabel } from '@/lib/catalogs/rules';
import { REPEAT_FREQS, REPEAT_LABELS } from '@/lib/repeats/schedule';

export type { RecordKind };

/**
 * Las preguntas de cada registro de MiCartera y cómo se convierten en el envío de la pantalla correspondiente.
 * Todo es cálculo puro: aquí no se llama a la IA ni a la base.
 */
export interface Choice {
  value: string;
  label: string;
}

export interface RecordData {
  today: string;
  currency: string;
  accounts: { id: string; name: string; currency: string }[];
  /** Tarjetas de débito sin cuenta asociada no sirven para pagar y no se incluyen. */
  cards: {
    id: string;
    label: string;
    currency: string;
    type: 'credit' | 'debit';
    cutDay: number | null;
  }[];
  categories: { id: string; name: string }[];
  contacts: { id: string; name: string; email: string | null; phone: string | null }[];
  relationships: string[];
  deliveryModes: { id: string; label: string; behavior: string }[];
  loanCategories: { id: string; label: string }[];
  familyLoans: { id: string; person: string; balance: number; currency: string }[];
  interestLoans: {
    id: string;
    borrower: string;
    currency: string;
    number: number;
    amount: number;
    due: string;
  }[];
  debts: { id: string; name: string; balance: number; currency: string }[];
  incomeTypes: { id: string; label: string; behavior: string }[];
  debtTypes: { id: string; label: string }[];
  creditors: { id: string; name: string }[];
  /** Los préstamos con interés son de Plus cuando los candados están puestos. */
  interestLoansLocked: boolean;
}

/** Respuestas por nombre de dato. Un dato opcional saltado queda como cadena vacía. */
export type Answers = Record<string, string>;

export interface Step {
  key: string;
  /** Lo que pregunta MiCartera. */
  question: string;
  /** Cómo se llama el dato en el resumen. */
  label: string;
  input: 'money' | 'number' | 'date' | 'choice' | 'person' | 'email' | 'text';
  choices?: Choice[];
  optional?: boolean;
}

export const KIND_LABELS: Record<RecordKind, string> = {
  expense: 'Un gasto',
  income: 'Un ingreso',
  family_loan: 'Un préstamo que hice',
  family_payment: 'Me abonaron un préstamo',
  interest_loan: 'Un préstamo con interés',
  interest_payment: 'Me pagaron una cuota',
  debt_payment: 'Pagué una deuda mía',
  new_debt: 'Una deuda nueva mía',
  repeat: 'Algo que se repite',
};

const INTEREST_TYPES: Choice[] = [
  { value: 'compound', label: 'Cuota fija sobre saldo' },
  { value: 'simple', label: 'Interés simple' },
];

const PAYMENT_METHODS: Choice[] = ['Efectivo', 'Transferencia', 'Otro'].map((m) => ({
  value: m,
  label: m,
}));

export function money(amount: number, currency: string): string {
  return new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);
}

/** «$1,250.50», «12,50» o «100» → número con dos decimales; `null` si no es un monto. */
export function parseAmount(raw: string): number | null {
  let clean = raw.replace(/[^\d.,-]/g, '');
  if (/^\d+,\d{1,2}$/.test(clean)) clean = clean.replace(',', '.');
  else clean = clean.replaceAll(',', '');
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100) / 100;
}

const accountChoices = (data: RecordData, currency?: string): Choice[] => {
  const same = currency ? data.accounts.filter((a) => a.currency === currency) : [];
  return (same.length > 0 ? same : data.accounts).map((a) => ({
    value: a.id,
    label: `${a.name} (${a.currency})`,
  }));
};

const personChoices = (data: RecordData): Choice[] =>
  data.contacts.map((c) => ({ value: `contact:${c.id}`, label: c.name }));

const isNewPerson = (answers: Answers) =>
  !!answers.person && !answers.person.startsWith('contact:');

const contactOf = (answers: Answers, data: RecordData) =>
  answers.person?.startsWith('contact:')
    ? data.contacts.find((c) => c.id === answers.person!.slice(8))
    : undefined;

/**
 * Lo que se pregunta según la persona. Si no está en los contactos: si se guarda y, si es un deudor, su correo para
 * avisarle. Si es un contacto con correo: si se le avisa.
 */
function personSteps(kind: RecordKind, answers: Answers, data: RecordData): Step[] {
  const debtor = kind !== 'new_debt';
  const email = debtor && contactOf(answers, data)?.email;
  if (email) {
    return [
      {
        key: 'reminders',
        question: `¿Le mando los recordatorios de pago y su estado de cuenta a ${email}?`,
        label: 'Avisarle por correo',
        input: 'choice',
        choices: [
          { value: 'yes', label: 'Sí' },
          { value: 'no', label: 'No' },
        ],
        optional: true,
      },
    ];
  }
  if (!isNewPerson(answers)) return [];
  const steps: Step[] = [
    {
      key: 'save_contact',
      question: `¿Guardo a ${answers.person} en tus contactos?`,
      label: 'Guardar en contactos',
      input: 'choice',
      choices: debtor
        ? [
            { value: 'person', label: 'Sí' },
            { value: 'no', label: 'No' },
          ]
        : [
            { value: 'person', label: 'Sí, es una persona' },
            { value: 'institution', label: 'Sí, es una institución' },
            { value: 'no', label: 'No' },
          ],
      optional: true,
    },
  ];
  if (!debtor) return steps;
  const saving = answers.save_contact === 'person';
  if ((kind === 'family_loan' || saving) && data.relationships.length > 0) {
    steps.push({
      key: 'relationship',
      question: '¿Qué es tuyo?',
      label: 'Parentesco',
      input: 'choice',
      choices: data.relationships.map((r) => ({ value: r, label: r })),
      optional: true,
    });
  }
  steps.push({
    key: 'email',
    question:
      '¿A qué correo le mando los recordatorios de pago y su estado de cuenta? Sáltalo si no quieres que le lleguen.',
    label: 'Avisarle por correo',
    input: 'email',
    optional: true,
  });
  return steps;
}

const creditCards = (data: RecordData) => data.cards.filter((c) => c.type === 'credit');

const payChoices = (data: RecordData): Choice[] => [
  ...data.accounts.map((a) => ({ value: `account:${a.id}`, label: `${a.name} (${a.currency})` })),
  ...data.cards.map((c) => ({ value: `card:${c.id}`, label: `${c.label} (${c.currency})` })),
];

const isSalary = (answers: Answers, data: RecordData) =>
  data.incomeTypes.find((t) => t.id === answers.income_type_id)?.behavior === 'salary';

function modeOf(answers: Answers, data: RecordData) {
  return data.deliveryModes.find((m) => m.id === answers.delivery_mode_id);
}

const usesCard = (behavior: string | undefined) =>
  behavior === 'credit_purchase' || behavior === 'credit_cash_advance';

/** La tarjeta de crédito de una compra, que es lo único que admite cuotas. */
function installmentCard(kind: RecordKind, answers: Answers, data: RecordData) {
  if (kind === 'expense') {
    const id = answers.pay?.startsWith('card:') ? answers.pay.slice(5) : null;
    return creditCards(data).find((c) => c.id === id) ?? null;
  }
  if (kind === 'family_loan' && modeOf(answers, data)?.behavior === 'credit_purchase') {
    return creditCards(data).find((c) => c.id === answers.origin) ?? null;
  }
  return null;
}

function installmentSteps(kind: RecordKind, answers: Answers, data: RecordData): Step[] {
  if (!installmentCard(kind, answers, data)) return [];
  const steps: Step[] = [
    {
      key: 'installments_count',
      question: '¿Lo vas a pagar en cuotas? Dime cuántas.',
      label: 'Cuotas',
      input: 'number',
      optional: true,
    },
  ];
  if (answers.installments_count) {
    steps.push({
      key: 'interest_rate_annual',
      question: '¿Qué interés anual te cobran? Escribe 0 si son sin interés.',
      label: 'Interés anual (%)',
      input: 'number',
    });
  }
  return steps;
}

const note: Step = {
  key: 'notes',
  question: '¿Alguna nota?',
  label: 'Nota',
  input: 'text',
  optional: true,
};

const dateStep = (key: string, label: string): Step => ({
  key,
  question: '¿Qué día fue?',
  label,
  input: 'date',
});

/** La fecha de cada registro: se llena con hoy y se cambia desde el resumen. */
export const DATE_KEY: Record<RecordKind, string> = {
  expense: 'transaction_date',
  income: 'income_date',
  family_loan: 'delivery_date',
  family_payment: 'paid_at',
  interest_loan: 'start_date',
  interest_payment: 'payment_date',
  debt_payment: 'payment_date',
  new_debt: 'start_date',
  repeat: 'next_run_date',
};

/** Un movimiento fijo: no anota nada hoy, deja programado lo que viene. */
function repeatSteps(answers: Answers, data: RecordData): Step[] {
  const income = answers.movement === 'ingreso';
  const place: Step[] = !answers.movement
    ? []
    : income
      ? [
          {
            key: 'income_type_id',
            question: '¿Qué tipo de ingreso es?',
            label: 'Tipo',
            input: 'choice',
            choices: data.incomeTypes.map((t) => ({ value: t.id, label: t.label })),
          },
          {
            key: 'account_id',
            question: '¿A qué cuenta entra?',
            label: 'Cuenta',
            input: 'choice',
            choices: accountChoices(data),
          },
        ]
      : [
          {
            key: 'pay',
            question: '¿Con qué lo pagas?',
            label: 'Pagado con',
            input: 'choice',
            choices: payChoices(data),
          },
          {
            key: 'category_id',
            question: '¿En qué categoría va?',
            label: 'Categoría',
            input: 'choice',
            choices: data.categories.map((c) => ({ value: c.id, label: c.name })),
            optional: true,
          },
        ];
  return [
    {
      key: 'movement',
      question: '¿Es algo que pagas o algo que recibes?',
      label: 'Movimiento',
      input: 'choice',
      choices: [
        { value: 'gasto', label: 'Lo pago (gasto)' },
        { value: 'ingreso', label: 'Lo recibo (ingreso)' },
      ],
    },
    {
      key: 'name',
      question: '¿Cómo se llama? (alquiler, internet, sueldo…)',
      label: 'Nombre',
      input: 'text',
    },
    { key: 'amount', question: '¿De cuánto es?', label: 'Monto', input: 'money' },
    {
      key: 'frequency',
      question: '¿Cada cuánto se repite?',
      label: 'Se repite',
      input: 'choice',
      choices: REPEAT_FREQS.map((f) => ({ value: f, label: REPEAT_LABELS[f] })),
    },
    ...place,
    {
      key: 'mode',
      question: '¿Lo anoto solo, o ese día te pregunto el monto? (útil si cambia, como la luz)',
      label: 'Cómo se anota',
      input: 'choice',
      choices: [
        { value: 'auto', label: 'Anótalo solo' },
        { value: 'ask', label: 'Pregúntame antes' },
      ],
    },
    {
      key: 'end_date',
      question: '¿Termina en alguna fecha?',
      label: 'Termina',
      input: 'date',
      optional: true,
    },
    note,
    {
      key: 'next_run_date',
      question: '¿Qué día toca la próxima vez?',
      label: 'Próxima fecha',
      input: 'date',
    },
  ];
}

/** Todos los datos de un registro, en el orden en que se preguntan. Cambia según lo ya contestado. */
export function stepsFor(kind: RecordKind, answers: Answers, data: RecordData): Step[] {
  const date = dateStep(DATE_KEY[kind], 'Fecha');

  if (kind === 'repeat') return repeatSteps(answers, data);

  if (kind === 'expense') {
    return [
      { key: 'amount', question: '¿Cuánto gastaste?', label: 'Monto', input: 'money' },
      {
        key: 'pay',
        question: '¿Con qué pagaste?',
        label: 'Pagado con',
        input: 'choice',
        choices: payChoices(data),
      },
      {
        key: 'category_id',
        question: '¿En qué categoría va?',
        label: 'Categoría',
        input: 'choice',
        choices: data.categories.map((c) => ({ value: c.id, label: c.name })),
        optional: true,
      },
      {
        key: 'merchant_name',
        question: '¿Dónde fue?',
        label: 'Comercio',
        input: 'text',
        optional: true,
      },
      ...installmentSteps(kind, answers, data),
      note,
      date,
    ];
  }

  if (kind === 'income') {
    const gross: Step[] = isSalary(answers, data)
      ? [
          {
            key: 'gross_amount',
            question: '¿Cuánto era antes de los descuentos?',
            label: 'Antes de descuentos',
            input: 'money',
            optional: true,
          },
        ]
      : [];
    return [
      { key: 'amount', question: '¿Cuánto recibiste?', label: 'Monto recibido', input: 'money' },
      {
        key: 'income_type_id',
        question: '¿Qué tipo de ingreso es?',
        label: 'Tipo',
        input: 'choice',
        choices: data.incomeTypes.map((t) => ({ value: t.id, label: t.label })),
      },
      {
        key: 'source_name',
        question: '¿De quién o de qué fue? (empresa, cliente, venta…)',
        label: 'Origen',
        input: 'text',
      },
      {
        key: 'account_id',
        question: '¿A qué cuenta entró?',
        label: 'Cuenta',
        input: 'choice',
        choices: accountChoices(data),
      },
      ...gross,
      note,
      date,
    ];
  }

  if (kind === 'new_debt') {
    return [
      {
        key: 'person',
        question: '¿A quién le debes?',
        label: 'Acreedor',
        input: 'person',
        choices: data.creditors.map((c) => ({ value: `contact:${c.id}`, label: c.name })),
      },
      {
        key: 'original_amount',
        question: '¿De cuánto fue la deuda?',
        label: 'Monto inicial',
        input: 'money',
      },
      {
        key: 'liability_type_id',
        question: '¿Qué tipo de deuda es?',
        label: 'Tipo',
        input: 'choice',
        choices: data.debtTypes.map((t) => ({ value: t.id, label: t.label })),
      },
      {
        key: 'interest_rate_annual',
        question: '¿Qué interés anual te cobran? Escribe 0 si no te cobran.',
        label: 'Interés anual (%)',
        input: 'number',
      },
      ...personSteps(kind, answers, data),
      {
        key: 'current_balance',
        question: '¿Cuánto debes hoy? Si es lo mismo, sáltalo.',
        label: 'Debes hoy',
        input: 'money',
        optional: true,
      },
      {
        key: 'monthly_payment',
        question: '¿Cuánto pagas al mes?',
        label: 'Pago mensual',
        input: 'money',
        optional: true,
      },
      {
        key: 'next_payment_date',
        question: '¿Cuándo es el próximo pago?',
        label: 'Próximo pago',
        input: 'date',
        optional: true,
      },
      {
        key: 'term_months',
        question: '¿A cuántos meses?',
        label: 'Plazo en meses',
        input: 'number',
        optional: true,
      },
      {
        key: 'name',
        question: '¿Con qué nombre la guardo?',
        label: 'Nombre',
        input: 'text',
        optional: true,
      },
      note,
      dateStep(DATE_KEY[kind], 'Desde'),
    ];
  }

  if (kind === 'family_loan') {
    const behavior = modeOf(answers, data)?.behavior;
    const origin: Step[] = !behavior
      ? []
      : usesCard(behavior)
        ? [
            {
              key: 'origin',
              question: '¿Con qué tarjeta de crédito?',
              label: 'Tarjeta',
              input: 'choice',
              choices: creditCards(data).map((c) => ({
                value: c.id,
                label: `${c.label} (${c.currency})`,
              })),
            },
          ]
        : [
            {
              key: 'origin',
              question: '¿De qué cuenta salió?',
              label: 'Cuenta',
              input: 'choice',
              choices: accountChoices(data),
            },
          ];
    const extra: Step[] = personSteps(kind, answers, data);
    extra.push({
      key: 'agreed_payment_date',
      question: '¿Para cuándo quedó en pagarte?',
      label: 'Fecha acordada de pago',
      input: 'date',
      optional: true,
    });
    if (data.loanCategories.length > 0) {
      extra.push({
        key: 'category_id',
        question: '¿Para qué era?',
        label: 'Destino',
        input: 'choice',
        choices: data.loanCategories.map((c) => ({ value: c.id, label: c.label })),
        optional: true,
      });
    }
    if (data.debts.length > 0) {
      extra.push({
        key: 'funded_by_debt_id',
        question: '¿Lo prestaste con dinero de un crédito tuyo?',
        label: 'Financiado con',
        input: 'choice',
        choices: data.debts.map((d) => ({ value: d.id, label: d.name })),
        optional: true,
      });
    }
    return [
      {
        key: 'person',
        question: '¿A quién le prestaste?',
        label: 'Persona',
        input: 'person',
        choices: personChoices(data),
      },
      { key: 'amount', question: '¿Cuánto le prestaste?', label: 'Monto', input: 'money' },
      {
        key: 'delivery_mode_id',
        question: '¿Cómo se lo entregaste?',
        label: 'Modalidad',
        input: 'choice',
        choices: data.deliveryModes.map((m) => ({ value: m.id, label: m.label })),
      },
      ...origin,
      ...installmentSteps(kind, answers, data),
      ...extra,
      note,
      date,
    ];
  }

  if (kind === 'family_payment') {
    const loan = data.familyLoans.find((l) => l.id === answers.loan_id);
    return [
      {
        key: 'loan_id',
        question: '¿Quién te abonó?',
        label: 'Préstamo',
        input: 'choice',
        choices: data.familyLoans.map((l) => ({
          value: l.id,
          label: `${l.person} — debe ${money(l.balance, l.currency)}`,
        })),
      },
      { key: 'amount', question: '¿Cuánto te abonó?', label: 'Monto', input: 'money' },
      {
        key: 'destination_account_id',
        question: '¿A qué cuenta entró?',
        label: 'Cuenta',
        input: 'choice',
        choices: accountChoices(data, loan?.currency),
      },
      {
        key: 'payment_method',
        question: '¿Cómo te pagó?',
        label: 'Forma de pago',
        input: 'choice',
        choices: PAYMENT_METHODS,
        optional: true,
      },
      note,
      date,
    ];
  }

  if (kind === 'interest_loan') {
    return [
      {
        key: 'person',
        question: '¿A quién le prestaste?',
        label: 'Persona',
        input: 'person',
        choices: personChoices(data),
      },
      { key: 'principal', question: '¿Cuánto le prestaste?', label: 'Capital', input: 'money' },
      {
        key: 'interest_rate_monthly',
        question: '¿Qué interés mensual le cobras (%)?',
        label: 'Interés mensual (%)',
        input: 'number',
      },
      {
        key: 'term_months',
        question: '¿A cuántos meses?',
        label: 'Plazo en meses',
        input: 'number',
      },
      {
        key: 'interest_type',
        question: '¿Cómo se calcula el interés?',
        label: 'Tipo de interés',
        input: 'choice',
        choices: INTEREST_TYPES,
      },
      {
        key: 'payment_day',
        question: '¿Qué día del mes te paga (1 a 31)?',
        label: 'Día de pago',
        input: 'number',
      },
      ...personSteps(kind, answers, data),
      {
        key: 'account_id',
        question: '¿De qué cuenta salió?',
        label: 'Cuenta',
        input: 'choice',
        choices: accountChoices(data),
        optional: true,
      },
      {
        key: 'late_fee_rate',
        question: '¿Cobras mora? Dime el porcentaje.',
        label: 'Mora (%)',
        input: 'number',
        optional: true,
      },
      note,
      date,
    ];
  }

  if (kind === 'interest_payment') {
    return [
      {
        key: 'loan_id',
        question: '¿Quién te pagó la cuota?',
        label: 'Cuota',
        input: 'choice',
        choices: data.interestLoans.map((l) => ({
          value: l.id,
          label: `${l.borrower} — cuota ${l.number} de ${money(l.amount, l.currency)}`,
        })),
      },
      note,
      date,
    ];
  }

  return [
    {
      key: 'debt_id',
      question: '¿Qué deuda pagaste?',
      label: 'Deuda',
      input: 'choice',
      choices: data.debts.map((d) => ({
        value: d.id,
        label: `${d.name} — debes ${money(d.balance, d.currency)}`,
      })),
    },
    { key: 'amount', question: '¿Cuánto pagaste?', label: 'Monto', input: 'money' },
    note,
    date,
  ];
}

/** Con hoy como fecha, salvo que ya venga otra. */
export function startAnswers(kind: RecordKind, data: RecordData, answers: Answers = {}): Answers {
  // La próxima vez de un movimiento fijo no se supone: con «anótalo solo», hoy se anotaría de inmediato.
  if (kind === 'repeat') return { ...answers };
  return { ...answers, [DATE_KEY[kind]]: answers[DATE_KEY[kind]] || data.today };
}

/** La siguiente pregunta: primero lo indispensable y después lo opcional. `null` cuando ya está todo. */
export function nextStep(kind: RecordKind, answers: Answers, data: RecordData): Step | null {
  const pending = stepsFor(kind, answers, data).filter((s) => answers[s.key] === undefined);
  return pending.find((s) => !s.optional) ?? pending[0] ?? null;
}

/** Los datos indispensables que aún faltan. */
export function missingRequired(kind: RecordKind, answers: Answers, data: RecordData): Step[] {
  return stepsFor(kind, answers, data).filter((s) => !s.optional && !answers[s.key]);
}

export type Checked = { ok: true; value: string } | { ok: false; error: string };

const isDate = (v: string) => {
  const t = Date.parse(`${v}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(t) &&
    new Date(t).toISOString().slice(0, 10) === v
  );
};

const WHOLE: Record<string, [number, number]> = {
  installments_count: [2, 120],
  term_months: [1, 360],
  payment_day: [1, 31],
};

/** Revisa una respuesta antes de aceptarla, con los mismos límites de las pantallas. */
export function checkAnswer(
  kind: RecordKind,
  step: Step,
  raw: string,
  answers: Answers,
  data: RecordData,
): Checked {
  const value = raw.trim();
  const fail = (error: string): Checked => ({ ok: false, error });
  if (!value)
    return step.optional ? { ok: true, value: '' } : fail('Necesito este dato para guardar.');

  if (step.input === 'money') {
    const amount = parseAmount(value);
    if (amount === null || amount <= 0)
      return fail('Escribe un monto mayor a 0, por ejemplo 12.50.');
    if (kind === 'family_payment') {
      const loan = data.familyLoans.find((l) => l.id === answers.loan_id);
      if (loan && amount > loan.balance) {
        return fail(
          `El abono no puede pasar de lo que debe: ${money(loan.balance, loan.currency)}.`,
        );
      }
    }
    if (step.key === 'gross_amount' && amount < Number(answers.amount ?? 0)) {
      return fail('Antes de los descuentos no puede ser menos de lo que recibiste.');
    }
    return { ok: true, value: String(amount) };
  }
  if (step.input === 'number') {
    const n = Number(value.replace('%', '').replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return fail('Escribe solo el número.');
    const whole = WHOLE[step.key];
    if (whole && (!Number.isInteger(n) || n < whole[0] || n > whole[1])) {
      return fail(`Debe ser un número entero entre ${whole[0]} y ${whole[1]}.`);
    }
    if (step.key === 'interest_rate_monthly' && !(n > 0 && n <= 100))
      return fail('La tasa debe ser mayor a 0.');
    if (!whole && n > 100) return fail('Ese porcentaje es demasiado alto.');
    return { ok: true, value: String(n) };
  }
  if (step.input === 'email') {
    const email = normalizedEmailSchema.safeParse(value);
    return email.success
      ? { ok: true, value: email.data }
      : fail('Revisa el correo: algo como nombre@ejemplo.com.');
  }
  if (step.input === 'person') {
    // Escribió completo el nombre de un contacto: es esa persona, no una nueva.
    const known = (step.choices ?? []).filter(
      (c) => normalizeLabel(c.label) === normalizeLabel(value),
    );
    return { ok: true, value: known.length === 1 ? known[0]!.value : value.slice(0, 100) };
  }
  if (step.input === 'date') {
    if (!isDate(value)) return fail('Elige una fecha válida.');
    if (kind === 'repeat' && value < data.today) return fail('Esa fecha ya pasó.');
    return { ok: true, value };
  }
  if (step.input === 'choice') {
    return step.choices?.some((c) => c.value === value)
      ? { ok: true, value }
      : fail('Elige una de las opciones.');
  }
  return { ok: true, value: value.slice(0, 500) };
}

/** Guarda una respuesta y borra las que dependían de ella y ya no valen. */
export function applyAnswer(
  kind: RecordKind,
  answers: Answers,
  key: string,
  value: string,
  data: RecordData,
): Answers {
  const next = { ...answers, [key]: value };
  if (
    kind === 'income' &&
    key === 'amount' &&
    Number(next.gross_amount || Infinity) < Number(value)
  ) {
    delete next.gross_amount;
  }
  if (key === 'person' && value !== answers.person) {
    // Esas respuestas eran de la persona anterior.
    delete next.save_contact;
    delete next.relationship;
    delete next.email;
    delete next.reminders;
  }
  if (key === 'delivery_mode_id' || key === 'loan_id') {
    delete next.origin;
    delete next.destination_account_id;
    if (key === 'loan_id') delete next.amount;
    else {
      delete next.installments_count;
      delete next.interest_rate_annual;
    }
  }
  if (key === 'movement') {
    delete next.pay;
    delete next.category_id;
    delete next.account_id;
    delete next.income_type_id;
  }
  if (key === 'pay' || key === 'origin' || (key === 'installments_count' && !value)) {
    if (key !== 'installments_count' && !installmentCard(kind, next, data))
      delete next.installments_count;
    if (!next.installments_count) delete next.interest_rate_annual;
  }
  return next;
}

export function summarize(
  kind: RecordKind,
  answers: Answers,
  data: RecordData,
): { key: string; label: string; value: string }[] {
  const currency = currencyOf(kind, answers, data);
  const rows = stepsFor(kind, answers, data)
    .filter((s) => answers[s.key])
    .map((s) => {
      const raw = answers[s.key]!;
      const value =
        s.input === 'money'
          ? money(Number(raw), currency)
          : (s.choices?.find((c) => c.value === raw)?.label ?? raw);
      return { key: s.key, label: s.label, value };
    });
  if (kind === 'interest_payment') {
    const loan = data.interestLoans.find((l) => l.id === answers.loan_id);
    if (loan)
      rows.splice(1, 0, {
        key: 'amount',
        label: 'Monto',
        value: money(loan.amount, loan.currency),
      });
  }
  return rows;
}

function currencyOf(kind: RecordKind, answers: Answers, data: RecordData): string {
  const account = (id: string | undefined) => data.accounts.find((a) => a.id === id)?.currency;
  const card = (id: string | undefined) => data.cards.find((c) => c.id === id)?.currency;
  switch (kind) {
    case 'repeat':
    case 'expense': {
      // Un ingreso fijo toma la moneda de su cuenta.
      if (answers.movement === 'ingreso') return account(answers.account_id) ?? data.currency;
      const [type, id] = (answers.pay ?? '').split(':');
      return (type === 'card' ? card(id) : account(id)) ?? data.currency;
    }
    case 'income':
      return account(answers.account_id) ?? data.currency;
    case 'new_debt':
      return data.currency;
    case 'family_loan':
      return card(answers.origin) ?? account(answers.origin) ?? data.currency;
    case 'family_payment':
      return data.familyLoans.find((l) => l.id === answers.loan_id)?.currency ?? data.currency;
    case 'interest_loan':
      return account(answers.account_id) ?? data.currency;
    case 'interest_payment':
      return data.interestLoans.find((l) => l.id === answers.loan_id)?.currency ?? data.currency;
    case 'debt_payment':
      return data.debts.find((d) => d.id === answers.debt_id)?.currency ?? data.currency;
  }
}

/**
 * Los mismos campos que manda la pantalla de cada registro, para guardar con su acción y sus validaciones.
 */
export function toFields(
  kind: RecordKind,
  answers: Answers,
  data: RecordData,
): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (name: string, value: string | null | undefined) => {
    if (value) out[name] = value;
  };
  const copy = (...names: string[]) => names.forEach((n) => put(n, answers[n]));
  const currency = currencyOf(kind, answers, data);
  const contact = contactOf(answers, data);

  const person = (nameField: string, emailField: string) => {
    if (contact) {
      put('contact_id', contact.id);
      if (contact.email && answers.reminders === 'yes') put('reminders_enabled', 'on');
      return;
    }
    put(nameField, answers.person);
    if (answers.save_contact && answers.save_contact !== 'no') put('save_contact', 'on');
    copy('relationship');
    if (!answers.email) return;
    put(emailField, answers.email);
    put('reminders_enabled', 'on');
  };

  const installments = (purchaseDate: string) => {
    const card = installmentCard(kind, answers, data);
    if (!card || !answers.installments_count) return;
    const rate = Number(answers.interest_rate_annual ?? 0);
    put('installments_enabled', 'on');
    put('installments_count', answers.installments_count);
    put(
      'first_billing_date',
      card.cutDay ? proposedFirstBillingDate(purchaseDate, card.cutDay) : purchaseDate,
    );
    put('installments_kind', rate > 0 ? 'interest' : 'free');
    if (rate > 0) put('interest_rate_annual', String(rate));
  };

  switch (kind) {
    case 'repeat': {
      const [type, id] = (answers.pay ?? '').split(':');
      put('payment_method', type);
      put(type === 'card' ? 'card_id' : 'account_id', id);
      put('currency', currency);
      copy('movement', 'name', 'amount', 'frequency', 'mode', 'next_run_date', 'end_date', 'notes');
      copy('category_id', 'income_type_id');
      if (answers.movement === 'ingreso') put('account_id', answers.account_id);
      break;
    }
    case 'expense': {
      const [type, id] = (answers.pay ?? '').split(':');
      put('payment_method', type);
      put(type === 'card' ? 'card_id' : 'account_id', id);
      put('currency', currency);
      copy('amount', 'transaction_date', 'category_id', 'merchant_name', 'notes');
      installments(answers.transaction_date!);
      break;
    }
    case 'income': {
      put('net_amount', answers.amount);
      // Sin descuentos anotados, lo recibido es el monto completo.
      put('gross_amount', (isSalary(answers, data) && answers.gross_amount) || answers.amount);
      put('currency', currency);
      put('is_collected', 'on');
      copy('income_type_id', 'source_name', 'account_id', 'income_date', 'notes');
      break;
    }
    case 'new_debt': {
      const creditor = answers.person?.startsWith('contact:')
        ? data.creditors.find((c) => c.id === answers.person!.slice(8))
        : undefined;
      const creditorName = creditor?.name ?? answers.person ?? '';
      const typeLabel =
        data.debtTypes.find((t) => t.id === answers.liability_type_id)?.label ?? 'Deuda';
      put('contact_id', creditor?.id);
      if (!creditor && answers.save_contact && answers.save_contact !== 'no') {
        put('save_contact', 'on');
        put('contact_entity_type', answers.save_contact);
      }
      put('creditor', creditorName);
      put('name', answers.name || `${typeLabel} ${creditorName}`.slice(0, 150));
      put('current_balance', answers.current_balance || answers.original_amount);
      put('currency', currency);
      if (answers.next_payment_date) put('next_payment_amount', answers.monthly_payment);
      copy(
        'original_amount',
        'liability_type_id',
        'interest_rate_annual',
        'monthly_payment',
        'next_payment_date',
        'term_months',
        'start_date',
        'notes',
      );
      break;
    }
    case 'family_loan': {
      person('person_name', 'person_email');
      put('original_amount', answers.amount);
      put('currency', currency);
      const mode = modeOf(answers, data);
      put('delivery_method', mode?.behavior);
      put(usesCard(mode?.behavior) ? 'origin_card_id' : 'origin_account_id', answers.origin);
      copy(
        'delivery_date',
        'delivery_mode_id',
        'category_id',
        'funded_by_debt_id',
        'agreed_payment_date',
        'notes',
      );
      installments(answers.delivery_date!);
      break;
    }
    case 'family_payment':
      copy('loan_id', 'amount', 'destination_account_id', 'payment_method', 'paid_at', 'notes');
      break;
    case 'interest_loan':
      person('borrower_name', 'borrower_email');
      put('currency', currency);
      copy(
        'principal',
        'interest_rate_monthly',
        'interest_type',
        'late_fee_rate',
        'term_months',
        'start_date',
        'payment_day',
        'account_id',
        'notes',
      );
      break;
    case 'interest_payment': {
      copy('loan_id', 'payment_date', 'notes');
      const loan = data.interestLoans.find((l) => l.id === answers.loan_id);
      put('amount', loan ? String(loan.amount) : undefined);
      break;
    }
    case 'debt_payment':
      copy('debt_id', 'amount', 'payment_date', 'notes');
      break;
  }
  return out;
}

/** Por qué no se puede empezar este registro, o `null` si se puede. */
export function blockedReason(kind: RecordKind, data: RecordData): string | null {
  const noAccounts = 'Primero agrega una cuenta en la sección Cuentas.';
  switch (kind) {
    case 'repeat':
    case 'expense':
      return data.accounts.length + data.cards.length > 0 ? null : noAccounts;
    case 'income':
      if (data.accounts.length === 0) return noAccounts;
      return data.incomeTypes.length > 0 ? null : 'No tienes tipos de ingreso disponibles.';
    case 'new_debt':
      return data.debtTypes.length > 0 ? null : 'No tienes tipos de deuda disponibles.';
    case 'family_loan':
      return data.accounts.length + creditCards(data).length > 0 && data.deliveryModes.length > 0
        ? null
        : noAccounts;
    case 'family_payment':
      if (data.familyLoans.length === 0) return 'No tienes préstamos pendientes de cobro.';
      return data.accounts.length > 0 ? null : noAccounts;
    case 'interest_loan':
      return data.interestLoansLocked ? 'Los préstamos con interés son parte del plan Plus.' : null;
    case 'interest_payment':
      return data.interestLoans.length > 0 ? null : 'No tienes cuotas pendientes por cobrar.';
    case 'debt_payment':
      return data.debts.length > 0 ? null : 'No tienes deudas activas registradas.';
  }
}
