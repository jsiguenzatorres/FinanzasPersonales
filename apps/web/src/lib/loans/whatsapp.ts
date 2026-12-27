/** Cobro por WhatsApp: el número y el mensaje ya escrito. Lo envía el usuario desde su WhatsApp; la app no manda nada. */

/**
 * Número como lo pide wa.me (con código de país y solo dígitos), o null si no se puede saber a cuál escribir. Un número
 * de 8 dígitos sin código es de El Salvador si el usuario es de ahí.
 */
export function whatsappNumber(
  phone: string | null | undefined,
  country: string | null = 'SV',
): string | null {
  const text = (phone ?? '').trim();
  // «00» al inicio es el prefijo internacional solo si sobran dígitos para un número local.
  const digits = text.replace(/\D/g, '').replace(/^00(?=\d{9})/, '');
  const hasCode = text.startsWith('+') || digits.length >= 11;
  if (hasCode) return digits.length >= 8 && digits.length <= 15 ? digits : null;
  return (country ?? 'SV') === 'SV' && digits.length === 8 ? `503${digits}` : null;
}

export function whatsappUrl(message: string, number: string | null): string {
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(message)}`;
}

const TITLES = /^(don|doña|dr|dra|lic|ing|sr|sra|srta|niña|tío|tía|mamá|papá|el|la)\.?$/i;

/** «María López» → «María»; con un trato delante («Don Luis») se deja completo. */
function greeting(name: string): string {
  const full = name.trim().replace(/\s+/g, ' ');
  const first = full.split(' ')[0]!;
  return `Hola ${TITLES.test(first) ? full : first}`;
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('es-SV', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 10)}T00:00:00Z`),
  );

/** Préstamo sin interés: el saldo y la fecha acordada, si hay. */
export function familyLoanMessage(loan: {
  name: string;
  balance: number;
  currency: string;
  dueDate: string | null;
  today: string;
}): string {
  const hello = `${greeting(loan.name)}, ¿cómo estás?`;
  const owed = money(loan.balance, loan.currency);
  const due = loan.dueDate?.slice(0, 10);
  if (!due) {
    return `${hello} Te escribo por el préstamo: quedan ${owed} pendientes. ¿Cuándo podrías abonarme? ¡Gracias!`;
  }
  if (due < loan.today) {
    return `${hello} Te escribo por el préstamo: quedan ${owed} pendientes y la fecha que acordamos era el ${longDate(due)}. ¿Cuándo podrías abonarme? ¡Gracias!`;
  }
  const when = due === loan.today ? 'hoy' : `el ${longDate(due)}`;
  return `${hello} Te recuerdo que quedan ${owed} pendientes del préstamo y la fecha que acordamos es ${when}. ¡Gracias!`;
}

interface Installment {
  installment_number: number;
  scheduled_date: string;
  payment: number;
}

/** Préstamo con interés: la próxima cuota o, si ya hay cuotas vencidas, cuántas y cuánto suman. */
export function interestLoanMessage(loan: {
  name: string;
  currency: string;
  /** Las cuotas sin pagar, en orden. */
  unpaid: Installment[];
  total: number;
  today: string;
}): string | null {
  const next = loan.unpaid[0];
  if (!next) return null;
  const hello = `${greeting(loan.name)}, ¿cómo estás?`;
  const late = loan.unpaid.filter((i) => i.scheduled_date.slice(0, 10) < loan.today);
  if (late.length > 1) {
    const sum = late.reduce((cents, i) => cents + Math.round(i.payment * 100), 0) / 100;
    return `${hello} Te escribo por el préstamo: hay ${late.length} cuotas vencidas que suman ${money(sum, loan.currency)}; la más antigua venció el ${longDate(next.scheduled_date)}. ¿Cuándo podrías pagarlas? ¡Gracias!`;
  }
  const which = `la cuota ${next.installment_number} de ${loan.total}, por ${money(next.payment, loan.currency)}`;
  if (late.length === 1) {
    return `${hello} Te escribo por el préstamo: ${which}, venció el ${longDate(next.scheduled_date)}. ¿Cuándo podrías pagarla? ¡Gracias!`;
  }
  const when =
    next.scheduled_date.slice(0, 10) === loan.today
      ? 'vence hoy'
      : `vence el ${longDate(next.scheduled_date)}`;
  return `${hello} Te recuerdo que ${which}, ${when}. ¡Gracias!`;
}
