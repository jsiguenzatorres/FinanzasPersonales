import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { NONE_KEY } from '@/lib/dashboard/panel/facts';
import { TERMS_LABELS } from '@/lib/installments/terms';
import { loadLoanFacts } from '@/lib/loans/load-loan-facts';
import { readAllPages } from '@/lib/read-all-pages';
import type { StatementLoan, StatementPayment } from './statement';

type Client = SupabaseClient<Database>;
type FamilyLoan = Database['public']['Tables']['family_loans']['Row'];

/** Cómo se entregó el dinero, para un préstamo que no salió de una compra. */
const DELIVERY: Record<string, string> = {
  cash: 'Préstamo en efectivo',
  transfer: 'Transferencia',
  debit: 'Pago con débito',
  credit_purchase: 'Compra con tarjeta',
  credit_cash_advance: 'Retiro de efectivo con tarjeta',
  bitcoin: 'Préstamo en bitcoin',
  crypto: 'Préstamo en criptomoneda',
};
const OWN_MONEY = 'Dinero propio';

interface Purchase {
  id: string;
  amount: number;
  merchant_name: string | null;
  description: string | null;
}

/** El comercio de la compra. Un préstamo directo guarda ahí el nombre de la persona, que no dice qué fue. */
export function loanConcept(
  loan: { delivery_method: string },
  purchase: Pick<Purchase, 'merchant_name' | 'description'> | undefined,
): string {
  const direct = purchase?.description?.startsWith('Préstamo familiar — ');
  const name = direct ? '' : purchase?.merchant_name?.trim() || purchase?.description?.trim();
  return name || (DELIVERY[loan.delivery_method] ?? 'Préstamo');
}

function required<T>(result: { data: T[] | null; error: unknown }): T[] {
  if (result.error) throw new Error('No se pudieron leer los préstamos.');
  return result.data ?? [];
}

const cleanEmail = (email: string | null) => email?.trim().toLowerCase() || null;

/** De 100 en 100: los ids viajan en la dirección de la consulta y esta tiene un largo máximo. */
async function byIds<T>(
  ids: readonly string[],
  read: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
    ids.slice(i * 100, (i + 1) * 100),
  );
  return (await Promise.all(chunks.map((chunk) => read(chunk).then(required)))).flat();
}

/**
 * Todo lo que le deben al usuario (préstamos familiares y Préstamos con interés), listo para el estado de cuenta. Los incobrables
 * no se incluyen: el usuario ya decidió no cobrarlos. Si algo no se puede leer, lanza: un estado de cuenta incompleto
 * es peor que ninguno.
 *
 * Se filtra por dueño porque la base también deja leer los préstamos donde el usuario es el DEUDOR (portal), y esos no
 * son dinero que le deban.
 */
export async function loadStatementLoans(
  supabase: Client,
  userId: string,
): Promise<StatementLoan[]> {
  const [family, familyPayments, portfolio, portfolioPayments, accounts] = await Promise.all([
    readAllPages<FamilyLoan>((from, to) =>
      supabase
        .from('family_loans')
        .select('*')
        .eq('user_id', userId)
        .neq('status', 'written_off')
        .order('id')
        .range(from, to),
    ),
    readAllPages<{ id: string; loan_id: string; amount: number; paid_at: string }>((from, to) =>
      supabase
        .from('family_loan_payments')
        .select('id, loan_id, amount, paid_at')
        .eq('user_id', userId)
        .order('id')
        .range(from, to),
    ),
    supabase
      .from('loan_portfolio')
      .select(
        'id, borrower_name, borrower_email, principal, balance_pending, currency, start_date, term_months, interest_rate_monthly, account_id, amortization, status, reminders_enabled',
      )
      .eq('user_id', userId)
      .is('deleted_at', null)
      .neq('status', 'written_off')
      .then(required),
    readAllPages<{
      id: string;
      loan_id: string;
      amount: number;
      principal_portion: number;
      payment_date: string;
    }>((from, to) =>
      supabase
        .from('loan_payments')
        .select('id, loan_id, amount, principal_portion, payment_date')
        .eq('user_id', userId)
        .order('id')
        .range(from, to),
    ),
    supabase.from('accounts').select('id, name').then(required),
  ]);

  const purchaseIds = [
    ...new Set(family.map((l) => l.transaction_id).filter((id): id is string => !!id)),
  ];
  const [facts, purchases, plans] = await Promise.all([
    family.length > 0 ? loadLoanFacts(supabase, family) : Promise.resolve([]),
    byIds<Purchase>(purchaseIds, (chunk) =>
      supabase
        .from('transactions')
        .select('id, amount, merchant_name, description')
        .in('id', chunk),
    ),
    byIds(purchaseIds, (chunk) =>
      supabase
        .from('cc_installment_plans')
        .select(
          'transaction_id, total_amount, installments_count, installment_amount, first_billing_date, interest_rate_annual, status',
        )
        .in('transaction_id', chunk)
        .neq('status', 'cancelled'),
    ),
  ]);
  if (!facts) throw new Error('No se pudieron leer los préstamos.');

  const grouped = new Map(
    facts.flatMap((group) =>
      group.lent.map((fact) => [
        fact.id,
        {
          source:
            fact.payment === NONE_KEY
              ? OWN_MONEY
              : (group.labels.payment[fact.payment] ?? OWN_MONEY),
          category: group.labels.category[fact.category] ?? 'Sin categoría',
          terms: fact.note ?? '',
        },
      ]),
    ),
  );
  const purchaseById = new Map(purchases.map((p) => [p.id, p]));
  const planByPurchase = new Map(plans.map((p) => [p.transaction_id, p]));
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const paymentsByLoan = new Map<string, StatementPayment[]>();
  const addPayment = (loanId: string, payment: StatementPayment) =>
    paymentsByLoan.set(loanId, [...(paymentsByLoan.get(loanId) ?? []), payment]);
  for (const p of familyPayments) {
    addPayment(p.loan_id, { id: p.id, date: p.paid_at, amount: p.amount, capital: p.amount });
  }
  for (const p of portfolioPayments) {
    addPayment(p.loan_id, {
      id: p.id,
      date: p.payment_date,
      amount: p.amount,
      capital: p.principal_portion,
    });
  }

  return [
    ...family.map((loan): StatementLoan => {
      const purchase = loan.transaction_id ? purchaseById.get(loan.transaction_id) : undefined;
      const info = grouped.get(`l:${loan.id}`);
      return {
        id: loan.id,
        kind: 'family',
        person: loan.person_name.trim() || 'Sin nombre',
        email: cleanEmail(loan.person_email),
        reminders: loan.reminders_enabled,
        concept: loanConcept(loan, purchase),
        source: info?.source ?? OWN_MONEY,
        category: info?.category ?? 'Sin categoría',
        terms: info?.terms || TERMS_LABELS.single,
        currency: loan.currency,
        date: loan.delivery_date,
        original: loan.original_amount,
        balance: loan.balance,
        dueDate: loan.agreed_payment_date,
        dueAmount: loan.balance,
        payments: paymentsByLoan.get(loan.id) ?? [],
        plan: loan.transaction_id ? (planByPurchase.get(loan.transaction_id) ?? null) : null,
        planShare:
          purchase && loan.linked_amount !== null && purchase.amount > 0
            ? Math.min(1, loan.linked_amount / purchase.amount)
            : 1,
      };
    }),
    ...portfolio.map((loan): StatementLoan => {
      const payments = paymentsByLoan.get(loan.id) ?? [];
      const schedule =
        (loan.amortization as unknown as { scheduled_date: string; payment: number }[] | null) ??
        [];
      const next = schedule[payments.length];
      return {
        id: loan.id,
        kind: 'portfolio',
        person: loan.borrower_name.trim() || 'Sin nombre',
        email: cleanEmail(loan.borrower_email),
        reminders: loan.reminders_enabled,
        concept: 'Préstamo con intereses',
        source: (loan.account_id && accountNames.get(loan.account_id)) || OWN_MONEY,
        category: 'Préstamo con intereses',
        terms: `${loan.term_months} cuotas al ${loan.interest_rate_monthly.toLocaleString('es-SV')} % mensual`,
        currency: loan.currency,
        date: loan.start_date,
        original: loan.principal,
        balance: loan.balance_pending,
        dueDate: next?.scheduled_date ?? null,
        dueAmount: next?.payment ?? 0,
        payments,
        plan: null,
        planShare: 1,
      };
    }),
  ];
}
