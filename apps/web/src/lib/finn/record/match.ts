import type { ParsedRecord } from '@flowfinance/finn/prompts/parse-record';
import {
  applyAnswer,
  checkAnswer,
  startAnswers,
  stepsFor,
  type Answers,
  type RecordData,
  type RecordKind,
} from './flows';

const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** El único elemento cuyo nombre coincide con lo dicho; `null` si no hay ninguno o hay varios. */
export function matchOne<T>(
  said: string | null | undefined,
  items: T[],
  nameOf: (item: T) => string,
): T | null {
  const wanted = normalize(said ?? '');
  if (!wanted) return null;
  const exact = items.filter((i) => normalize(nameOf(i)) === wanted);
  if (exact.length === 1) return exact[0]!;
  const partial = items.filter((i) => {
    const name = normalize(nameOf(i));
    return name.includes(wanted) || (name.length > 2 && wanted.includes(name));
  });
  return partial.length === 1 ? partial[0]! : null;
}

/** «Me pagó Persona» puede ser un abono o una cuota: decide en cuál de las dos listas está esa persona. */
function paymentKind(
  kind: RecordKind,
  person: string | null | undefined,
  data: RecordData,
): RecordKind {
  if (kind !== 'family_payment' && kind !== 'interest_payment') return kind;
  const family = matchOne(person, data.familyLoans, (l) => l.person);
  const interest = matchOne(person, data.interestLoans, (l) => l.borrower);
  if (family && !interest) return 'family_payment';
  if (interest && !family) return 'interest_payment';
  return kind;
}

/**
 * Convierte lo que entendió el modelo en respuestas ya revisadas. Lo que no coincida con los datos del usuario se
 * descarta y se preguntará.
 */
export function answersFromParsed(
  parsed: ParsedRecord & { kind: RecordKind },
  data: RecordData,
): { kind: RecordKind; answers: Answers } {
  // Quien cobra interés mensual hizo un préstamo con interés, aunque el modelo lo haya puesto como préstamo simple.
  // Lo mismo con quien dice cada cuánto paga o le pagan: es algo que se repite, no un gasto o ingreso de una vez.
  const repeats = Boolean(parsed.frequency) && (parsed.kind === 'expense' || parsed.kind === 'income');
  const said = repeats
    ? 'repeat'
    : parsed.kind === 'family_loan' && parsed.monthly_rate
      ? 'interest_loan'
      : parsed.kind;
  const kind = paymentKind(said, parsed.person, data);
  let answers = startAnswers(kind, data, {});

  const set = (key: string, value: string | number | null | undefined) => {
    if (value === null || value === undefined || value === '') return;
    const step = stepsFor(kind, answers, data).find((s) => s.key === key);
    if (!step) return;
    const checked = checkAnswer(kind, step, String(value), answers, data);
    if (checked.ok && checked.value) answers = applyAnswer(kind, answers, key, checked.value, data);
  };

  const account = matchOne(parsed.source_name, data.accounts, (a) => a.name);
  const card = matchOne(parsed.source_name, data.cards, (c) => c.label);

  switch (kind) {
    case 'repeat': {
      const flow = parsed.flow ?? (repeats ? parsed.kind : null);
      set('movement', flow === 'income' ? 'ingreso' : flow === 'expense' ? 'gasto' : null);
      set('name', parsed.merchant ?? parsed.person);
      set('amount', parsed.amount);
      set('frequency', parsed.frequency);
      if (answers.movement === 'ingreso') {
        set('account_id', account?.id);
        break;
      }
      const only = card ?? (data.cards.length === 1 ? data.cards[0]! : null);
      if (parsed.source_type === 'card' && only) set('pay', `card:${only.id}`);
      else if (account) set('pay', `account:${account.id}`);
      set('category_id', matchOne(parsed.category, data.categories, (c) => c.name)?.id);
      break;
    }
    case 'expense': {
      set('amount', parsed.amount);
      if (parsed.source_type === 'card') {
        const only = card ?? (data.cards.length === 1 ? data.cards[0]! : null);
        if (only) set('pay', `card:${only.id}`);
      } else if (account) {
        set('pay', `account:${account.id}`);
      }
      set('category_id', matchOne(parsed.category, data.categories, (c) => c.name)?.id);
      set('merchant_name', parsed.merchant);
      break;
    }
    case 'income': {
      set('amount', parsed.amount);
      set('source_name', parsed.person ?? parsed.merchant);
      set('account_id', account?.id);
      break;
    }
    case 'new_debt': {
      const creditor = matchOne(parsed.person, data.creditors, (c) => c.name);
      set('person', creditor ? `contact:${creditor.id}` : parsed.person);
      set('original_amount', parsed.amount);
      // Si la dijo al mes, se muestra al año para que la persona la revise.
      set(
        'interest_rate_annual',
        parsed.annual_rate ?? (parsed.monthly_rate ? parsed.monthly_rate * 12 : null),
      );
      set('monthly_payment', parsed.monthly_payment);
      set('term_months', parsed.months);
      break;
    }
    case 'family_loan':
    case 'interest_loan': {
      const contact = matchOne(parsed.person, data.contacts, (c) => c.name);
      set('person', contact ? `contact:${contact.id}` : parsed.person);
      if (kind === 'interest_loan') {
        set('principal', parsed.amount);
        set('interest_rate_monthly', parsed.monthly_rate);
        set('term_months', parsed.months);
        set('account_id', account?.id);
        break;
      }
      set('amount', parsed.amount);
      set('delivery_mode_id', data.deliveryModes.find((m) => m.behavior === parsed.delivery)?.id);
      set('origin', card?.id ?? account?.id);
      set('agreed_payment_date', parsed.due_date);
      break;
    }
    case 'family_payment': {
      set('loan_id', matchOne(parsed.person, data.familyLoans, (l) => l.person)?.id);
      set('amount', parsed.amount);
      set('destination_account_id', account?.id);
      break;
    }
    case 'interest_payment':
      set('loan_id', matchOne(parsed.person, data.interestLoans, (l) => l.borrower)?.id);
      break;
    case 'debt_payment': {
      set(
        'debt_id',
        matchOne(parsed.source_name ?? parsed.person ?? parsed.merchant, data.debts, (d) => d.name)
          ?.id,
      );
      set('amount', parsed.amount);
      break;
    }
  }

  set('installments_count', parsed.installments);
  set('interest_rate_annual', parsed.annual_rate);
  set('notes', parsed.note);
  set(stepsFor(kind, answers, data).at(-1)!.key, parsed.date);
  return { kind, answers };
}
