import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

type Client = SupabaseClient<Database>;

/** Columna de `goals` que apunta a cada tipo de deuda. */
const COLUMNS = {
  debt: 'debt_id',
  card: 'credit_card_id',
  manual: 'liability_id',
} as const;
type GoalDebtKind = keyof typeof COLUMNS;

export interface GoalDebtLink {
  debt_id: string | null;
  credit_card_id: string | null;
  liability_id: string | null;
}

/** Deuda que una meta puede seguir. `ref` es lo que viaja en el formulario: «debt:uuid». */
export interface GoalDebt {
  ref: string;
  kind: GoalDebtKind;
  name: string;
  balance: number;
  currency: string;
  /** Dónde se registra un pago. */
  href: string;
  /** Falso si el usuario la eliminó: su saldo ya no se mueve. */
  open: boolean;
}

export function goalDebtRef(goal: GoalDebtLink): string {
  for (const kind of Object.keys(COLUMNS) as GoalDebtKind[]) {
    const id = goal[COLUMNS[kind]];
    if (id) return `${kind}:${id}`;
  }
  return '';
}

/** Las tres columnas de la liga; solo se llena la que corresponde. */
export function goalDebtLink(ref: string): GoalDebtLink {
  const link: GoalDebtLink = { debt_id: null, credit_card_id: null, liability_id: null };
  const [kind, id] = ref.split(':');
  if (id && kind && kind in COLUMNS) link[COLUMNS[kind as GoalDebtKind]] = id;
  return link;
}

/** Las deudas del usuario que una meta puede seguir, más la que ya sigue aunque esté pagada o eliminada. */
export async function loadGoalDebts(
  supabase: Client,
  userId: string,
  current = '',
): Promise<GoalDebt[]> {
  const [debts, cards, liabilities] = await Promise.all([
    supabase
      .from('debts')
      .select('id, name, current_balance, currency, deleted_at')
      .eq('user_id', userId)
      .order('name'),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, current_balance, currency, status')
      .eq('user_id', userId)
      .eq('card_type', 'credit')
      .order('card_name'),
    supabase
      .from('manual_liabilities')
      .select('id, name, amount, currency, is_active')
      .eq('user_id', userId)
      .order('name'),
  ]);

  const all: GoalDebt[] = [
    ...(debts.data ?? []).map((d) => ({
      ref: `debt:${d.id}`,
      kind: 'debt' as const,
      name: d.name,
      balance: d.current_balance,
      currency: d.currency,
      href: `/app/deudas/${d.id}`,
      open: d.deleted_at === null,
    })),
    ...(cards.data ?? []).map((c) => ({
      ref: `card:${c.id}`,
      kind: 'card' as const,
      name: `${c.bank_name} ${c.card_name}`,
      balance: c.current_balance,
      currency: c.currency,
      href: `/app/tarjetas/${c.id}/pago`,
      open: c.status !== 'archived',
    })),
    ...(liabilities.data ?? []).map((l) => ({
      ref: `manual:${l.id}`,
      kind: 'manual' as const,
      name: l.name,
      balance: l.amount,
      currency: l.currency,
      href: `/app/patrimonio/pasivos/${l.id}/editar`,
      open: l.is_active,
    })),
  ];
  return all.filter((d) => d.ref === current || (d.open && d.balance > 0));
}
