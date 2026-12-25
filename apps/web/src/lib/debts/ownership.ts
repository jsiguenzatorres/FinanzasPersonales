import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import {
  splitBalance,
  splitCardBalance,
  splitCardDue,
  splitDebt,
  sumSplits,
  type CardCharge,
  type CardLoanClaim,
  type DebtSplit,
  type FundedLoanClaim,
} from '@flowfinance/shared/utils';
import { readAllPages } from '@/lib/read-all-pages';
import { textKey } from '@/lib/text-key';

type Client = SupabaseClient<Database>;

export interface OwnershipLoan {
  id: string;
  person_name: string;
  balance: number;
  original_amount: number;
  linked_amount: number | null;
  currency: string;
  transaction_id: string | null;
  funded_by_debt_id: string | null;
}

export interface OwnershipCharge {
  id: string;
  card_id: string | null;
  amount: number;
  transaction_date: string;
  created_at: string;
}

export interface OwnershipPlan {
  id: string;
  card_id: string;
  transaction_id: string | null;
  total_amount: number;
  installments_count: number;
  installment_amount: number;
  interest_rate_annual: number;
  first_billing_date: string;
  status: string;
}

export interface OwnershipRows {
  /** Préstamos familiares activos. */
  loans: OwnershipLoan[];
  /** Los movimientos con los que se hicieron esos préstamos. */
  loanCharges: OwnershipCharge[];
  /** Los cargos de esas tarjetas desde la primera compra para un familiar. */
  charges: OwnershipCharge[];
  /** Las compras a cuotas de esas tarjetas que no están canceladas. */
  plans: OwnershipPlan[];
}

/** De dónde salió el dinero de un préstamo familiar. */
export type LoanFunding = { type: 'debt' | 'card'; id: string } | { type: 'cash' };

export interface DebtOwnership {
  /** Falso si no se pudieron leer los préstamos: entonces no se separa nada y hay que decirlo. */
  complete: boolean;
  debt(debt: {
    id: string;
    current_balance: number;
    original_amount: number;
    currency: string;
  }): DebtSplit;
  card(card: { id: string; current_balance: number; currency: string }): DebtSplit;
  /** Lo que cobra la tarjeta en su próximo pago, a la fecha de ese pago. */
  cardDue(
    card: { id: string; current_balance: number; currency: string },
    due: number,
    asOf: string,
  ): DebtSplit;
  /** Lo que falta por facturar de una compra a cuotas. */
  plan(plan: { transaction_id: string | null }, pending: number): DebtSplit;
  funding(loanId: string): LoanFunding;
}

/** Arma el reparto a partir de las filas. Un préstamo en otra moneda que la deuda no se puede comparar y no se resta. */
export function buildOwnership(rows: OwnershipRows, today: string, complete = true): DebtOwnership {
  const person = (loan: OwnershipLoan) => ({
    key: textKey('p', loan.person_name),
    name: loan.person_name.trim(),
  });
  const chargeById = new Map(rows.loanCharges.map((c) => [c.id, c]));

  const fundedLoans = new Map<string, OwnershipLoan[]>();
  const cardLoans = new Map<string, { loan: OwnershipLoan; claim: CardLoanClaim }[]>();
  const loansByCharge = new Map<string, CardLoanClaim[]>();
  const funding = new Map<string, LoanFunding>();

  for (const loan of rows.loans) {
    // Si el usuario dijo con qué crédito lo financió, manda eso: así el préstamo no se cuenta en dos deudas.
    if (loan.funded_by_debt_id) {
      push(fundedLoans, loan.funded_by_debt_id, loan);
      funding.set(loan.id, { type: 'debt', id: loan.funded_by_debt_id });
      continue;
    }
    const charge = loan.transaction_id ? chargeById.get(loan.transaction_id) : undefined;
    if (!charge?.card_id) continue;
    const claim: CardLoanClaim = {
      ...person(loan),
      owed: loan.balance,
      chargeId: charge.id,
      share:
        loan.linked_amount === null || charge.amount <= 0
          ? 1
          : Math.min(1, loan.linked_amount / charge.amount),
    };
    push(cardLoans, charge.card_id, { loan, claim });
    push(loansByCharge, charge.id, claim);
    funding.set(loan.id, { type: 'card', id: charge.card_id });
  }

  const chargesByCard = new Map<string, CardCharge[]>();
  const planned = new Set<string>();
  for (const plan of rows.plans) {
    const id = plan.transaction_id ?? `plan:${plan.id}`;
    planned.add(id);
    push(chargesByCard, plan.card_id, {
      id,
      date: plan.first_billing_date,
      amount: plan.total_amount,
      plan,
    });
  }
  for (const charge of rows.charges) {
    if (!charge.card_id || planned.has(charge.id)) continue;
    push(chargesByCard, charge.card_id, {
      id: charge.id,
      date: charge.transaction_date,
      order: charge.created_at,
      amount: charge.amount,
    });
  }

  const claimsOf = (card: { id: string; currency: string }): CardLoanClaim[] =>
    (cardLoans.get(card.id) ?? [])
      .filter(({ loan }) => loan.currency === card.currency)
      .map(({ claim }) => claim);

  return {
    complete,
    debt: (debt) =>
      splitDebt(
        debt.current_balance,
        debt.original_amount,
        (fundedLoans.get(debt.id) ?? [])
          .filter((loan) => loan.currency === debt.currency)
          .map((loan): FundedLoanClaim => ({
            ...person(loan),
            owed: loan.balance,
            original: loan.original_amount,
          })),
      ),
    card: (card) =>
      splitCardBalance(
        card.current_balance,
        chargesByCard.get(card.id) ?? [],
        claimsOf(card),
        today,
      ),
    cardDue: (card, due, asOf) =>
      splitCardDue(
        due,
        card.current_balance,
        chargesByCard.get(card.id) ?? [],
        claimsOf(card),
        asOf,
      ),
    plan: (plan, pending) =>
      splitBalance(
        pending,
        (plan.transaction_id ? (loansByCharge.get(plan.transaction_id) ?? []) : []).map(
          (claim) => ({
            key: claim.key,
            name: claim.name,
            amount: Math.min(claim.owed, pending * claim.share),
          }),
        ),
      ),
    funding: (loanId) => funding.get(loanId) ?? { type: 'cash' },
  };
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

const NONE: OwnershipRows = { loans: [], loanCharges: [], charges: [], plans: [] };
const CHARGE_COLUMNS = 'id, card_id, amount, transaction_date, created_at';

/**
 * Lee lo necesario para separar las deudas del usuario entre propias y de familiares (RLS limita a las suyas). Si no
 * tiene préstamos activos solo hace una consulta. Si algo falla devuelve `complete: false` en vez de dar por propio
 * lo que no se sabe.
 */
export async function loadDebtOwnership(
  supabase: Client,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<DebtOwnership> {
  try {
    const loans = await readAllPages<OwnershipLoan>((from, to) =>
      supabase
        .from('family_loans')
        .select(
          'id, person_name, balance, original_amount, linked_amount, currency, transaction_id, funded_by_debt_id',
        )
        .eq('status', 'active')
        .gt('balance', 0)
        .order('id')
        .range(from, to),
    );
    const chargeIds = loans
      .filter((l) => !l.funded_by_debt_id)
      .map((l) => l.transaction_id)
      .filter((id): id is string => !!id);
    if (chargeIds.length === 0) return buildOwnership({ ...NONE, loans }, today);

    const loanCharges: OwnershipCharge[] = [];
    // De 100 en 100: los ids viajan en la dirección de la consulta y esta tiene un largo máximo.
    for (let i = 0; i < chargeIds.length; i += 100) {
      const { data, error } = await supabase
        .from('transactions')
        .select(CHARGE_COLUMNS)
        .in('id', chargeIds.slice(i, i + 100))
        .in('kind', ['cc_charge', 'cc_cash_advance'])
        .is('deleted_at', null);
      if (error) throw error;
      loanCharges.push(...(data ?? []));
    }
    const cardIds = [
      ...new Set(loanCharges.map((c) => c.card_id).filter((id): id is string => !!id)),
    ];
    if (cardIds.length === 0) return buildOwnership({ ...NONE, loans, loanCharges }, today);
    const since = loanCharges.reduce(
      (min, c) => (c.transaction_date < min ? c.transaction_date : min),
      loanCharges[0]!.transaction_date,
    );

    const [charges, plans] = await Promise.all([
      readAllPages<OwnershipCharge>((from, to) =>
        supabase
          .from('transactions')
          .select(CHARGE_COLUMNS)
          .in('card_id', cardIds)
          .in('kind', ['cc_charge', 'cc_cash_advance', 'interest_paid', 'fee'])
          .in('status', ['cleared', 'reconciled'])
          .is('deleted_at', null)
          .gte('transaction_date', since)
          .order('id')
          .range(from, to),
      ),
      readAllPages<OwnershipPlan>((from, to) =>
        supabase
          .from('cc_installment_plans')
          .select(
            'id, card_id, transaction_id, total_amount, installments_count, installment_amount, interest_rate_annual, first_billing_date, status',
          )
          .in('card_id', cardIds)
          .neq('status', 'cancelled')
          .order('id')
          .range(from, to),
      ),
    ]);
    return buildOwnership({ loans, loanCharges, charges, plans }, today);
  } catch {
    return buildOwnership(NONE, today, false);
  }
}

/**
 * Un pasivo manual no tiene préstamo vinculado: lo de la persona es lo que el usuario marcó (todo, si no puso una
 * parte). Usa la misma clave que los préstamos, así la misma persona se suma una sola vez en los reportes.
 */
export function splitManualLiability(liability: {
  amount: number;
  person_name: string | null;
  family_amount: number | null;
}): DebtSplit {
  const name = liability.person_name?.trim();
  if (!name) return splitBalance(liability.amount, []);
  return splitBalance(liability.amount, [
    { key: textKey('p', name), name, amount: liability.family_amount ?? liability.amount },
  ]);
}

/** Un reparto por moneda: montos de monedas distintas no se suman. */
export function splitsByCurrency(
  items: readonly { currency: string; split: DebtSplit }[],
): { currency: string; split: DebtSplit }[] {
  const groups = new Map<string, DebtSplit[]>();
  for (const { currency, split } of items) push(groups, currency, split);
  return [...groups]
    .map(([currency, splits]) => ({ currency, split: sumSplits(splits) }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}
