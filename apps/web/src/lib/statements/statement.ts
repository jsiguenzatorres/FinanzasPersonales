import {
  addDays,
  periodLongLabel,
  periodShortLabel,
  periodStart,
  planProgress,
  shiftPeriod,
  type InstallmentPlanLike,
} from '@flowfinance/shared/utils';

/** Un préstamo tal como puede verlo quien lo debe: sin notas, números de cuenta ni saldos de quien prestó. */
export interface StatementLoan {
  id: string;
  /** Con intereses = Préstamos con interés; sin intereses = préstamo a un familiar o amigo. */
  kind: 'family' | 'portfolio';
  person: string;
  email: string | null;
  /** Los avisos por correo de este préstamo están encendidos. Los apaga quien prestó o quien debe. */
  reminders: boolean;
  /** Qué fue: el comercio de la compra o cómo se entregó el dinero. */
  concept: string;
  /** De dónde salió el dinero: tarjeta, cuenta, crédito o dinero propio de quien prestó. */
  source: string;
  category: string;
  /** Forma de pago: «12 cuotas a tasa cero». */
  terms: string;
  currency: string;
  date: string;
  original: number;
  /** Lo que falta hoy. Con intereses, el capital. */
  balance: number;
  /** Fecha acordada o, con intereses, la de la próxima cuota. */
  dueDate: string | null;
  /** Lo que toca pagar en esa fecha. */
  dueAmount: number;
  payments: StatementPayment[];
  /** Plan de cuotas de la compra en la tarjeta de quien prestó. */
  plan: InstallmentPlanLike | null;
  /** Qué parte de esa compra es de esta persona (0 a 1). */
  planShare: number;
}

export interface StatementPayment {
  id: string;
  date: string;
  amount: number;
  /** Lo que baja la deuda; en un préstamo sin intereses, todo el abono. */
  capital: number;
}

export interface StatementRow {
  loan: StatementLoan;
  paid: number;
  balance: number;
}

export interface StatementDue {
  loan: StatementLoan;
  date: string;
  amount: number;
  /** «bank» = la cuota que cobra el banco; es una guía, no la fecha acordada. */
  kind: 'agreed' | 'bank';
  overdue: boolean;
}

export interface CurrencyStatement {
  currency: string;
  lent: number;
  paid: number;
  pending: number;
  overdue: number;
  /** Lo que pasó en el mes del corte. */
  month: { label: string; opening: number; lent: number; paid: number };
  /** Con saldo pendiente, de mayor a menor. */
  open: StatementRow[];
  /** Ya pagados. */
  settled: StatementRow[];
  bySource: { label: string; value: number }[];
  byCategory: { label: string; value: number }[];
  /** Saldo al cierre de los últimos meses. */
  evolution: { label: string; value: number }[];
  due: StatementDue[];
  payments: (StatementPayment & { loan: StatementLoan })[];
}

export interface Statement {
  person: string;
  /** Último día que incluye. */
  cut: string;
  currencies: CurrencyStatement[];
}

const MONTHS_SHOWN = 6;

const cents = (n: number): number => Math.round(n * 100);
const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + cents(value), 0) / 100;

/** Lo que faltaba al terminar un día: el saldo de hoy más lo que se abonó después. */
function balanceAt(loan: StatementLoan, day: string): number {
  if (loan.date > day) return 0;
  const later = sum(loan.payments.filter((p) => p.date > day).map((p) => p.capital));
  return Math.min(loan.original, sum([loan.balance, later]));
}

function totalsBy(rows: readonly StatementRow[], key: 'source' | 'category') {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const list = groups.get(row.loan[key]) ?? [];
    list.push(row.balance);
    groups.set(row.loan[key], list);
  }
  return [...groups]
    .map(([label, values]) => ({ label, value: sum(values) }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'es'));
}

function dueOf({ loan, balance }: StatementRow, cut: string): StatementDue[] {
  const list: StatementDue[] = [];
  if (loan.dueDate) {
    list.push({
      loan,
      date: loan.dueDate,
      amount: loan.kind === 'portfolio' ? loan.dueAmount : Math.min(balance, loan.dueAmount),
      kind: 'agreed',
      overdue: loan.dueDate < cut,
    });
  }
  if (loan.plan?.status === 'active') {
    const { next_billing_date: date, next_amount: amount } = planProgress(loan.plan, cut);
    if (date && amount) {
      const share = Math.min(balance, sum([amount * loan.planShare]));
      if (share > 0) list.push({ loan, date, amount: share, kind: 'bank', overdue: false });
    }
  }
  return list;
}

function currencyStatement(
  currency: string,
  loans: readonly StatementLoan[],
  cut: string,
): CurrencyStatement {
  const rows = loans.map((loan): StatementRow => {
    const balance = balanceAt(loan, cut);
    return { loan, balance, paid: sum([loan.original, -balance]) };
  });
  const open = rows
    .filter((row) => row.balance > 0)
    .sort((a, b) => b.balance - a.balance || a.loan.date.localeCompare(b.loan.date));
  const settled = rows
    .filter((row) => row.balance <= 0)
    .sort((a, b) => b.loan.date.localeCompare(a.loan.date));
  const payments = loans
    .flatMap((loan) => loan.payments.map((payment) => ({ ...payment, loan })))
    .filter((payment) => payment.date <= cut)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const due = open
    .flatMap((row) => dueOf(row, cut))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  const monthStart = periodStart(cut, 'month');
  const inMonth = (date: string) => date >= monthStart && date <= cut;
  const pendingAt = (day: string) => sum(loans.map((loan) => balanceAt(loan, day)));

  return {
    currency,
    lent: sum(rows.map((row) => row.loan.original)),
    paid: sum(rows.map((row) => row.paid)),
    pending: sum(open.map((row) => row.balance)),
    overdue: sum(due.filter((item) => item.overdue).map((item) => item.amount)),
    month: {
      label: periodLongLabel(monthStart, 'month'),
      opening: pendingAt(addDays(monthStart, -1)),
      lent: sum(rows.filter((row) => inMonth(row.loan.date)).map((row) => row.loan.original)),
      paid: sum(payments.filter((payment) => inMonth(payment.date)).map((p) => p.capital)),
    },
    open,
    settled,
    bySource: totalsBy(open, 'source'),
    byCategory: totalsBy(open, 'category'),
    evolution: Array.from({ length: MONTHS_SHOWN }, (_, i) => {
      const start = shiftPeriod(monthStart, 'month', i - MONTHS_SHOWN + 1);
      const last = addDays(shiftPeriod(start, 'month', 1), -1);
      return {
        label: periodShortLabel(start, 'month'),
        value: pendingAt(last < cut ? last : cut),
      };
    }),
    due,
    payments,
  };
}

/** El estado de cuenta de una persona a una fecha. Montos de monedas distintas no se suman: va uno por moneda. */
export function buildStatement(
  person: string,
  loans: readonly StatementLoan[],
  cut: string,
): Statement {
  const known = loans.filter((loan) => loan.date <= cut);
  const currencies = [...new Set(known.map((loan) => loan.currency))];
  return {
    person,
    cut,
    currencies: currencies
      .map((currency) =>
        currencyStatement(
          currency,
          known.filter((loan) => loan.currency === currency),
          cut,
        ),
      )
      .sort((a, b) => b.open.length - a.open.length || a.currency.localeCompare(b.currency)),
  };
}

/** Si vale la pena enviarlo: debe algo, o terminó de pagar en el mes del corte. */
export function worthSending(statement: Statement): boolean {
  return statement.currencies.some((c) => c.pending > 0 || c.month.paid > 0);
}
