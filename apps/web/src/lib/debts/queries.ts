import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { DebtOption } from '@flowfinance/shared/schemas';

type Client = SupabaseClient<Database>;

const COLUMNS = 'id, name, creditor, credit_reference, currency, current_balance, status';

interface DebtRow {
  id: string;
  name: string;
  creditor: string;
  credit_reference: string | null;
  currency: string;
  current_balance: number;
  status: string;
}

function toOption(row: DebtRow): DebtOption {
  return {
    id: row.id,
    name: row.name,
    creditor: row.creditor,
    reference: row.credit_reference,
    currency: row.currency,
    balance: row.current_balance,
  };
}

/**
 * Los créditos que se ofrecen en «¿Con qué crédito lo financiaste?»: las deudas activas del usuario (RLS limita a
 * las propias), más la que el préstamo ya tenía aunque se haya pagado o eliminado después, para no perderla de vista.
 */
export async function fetchDebtOptions(
  supabase: Client,
  currentId?: string | null,
): Promise<DebtOption[]> {
  const { data } = await supabase
    .from('debts')
    .select(COLUMNS)
    .is('deleted_at', null)
    .order('name');
  const rows = (data ?? []).filter((d) => d.status === 'active');

  if (currentId && !rows.some((d) => d.id === currentId)) {
    const { data: current } = await supabase
      .from('debts')
      .select(COLUMNS)
      .eq('id', currentId)
      .maybeSingle();
    if (current) rows.push(current);
  }
  return rows.map(toOption);
}

/**
 * Una deuda por id para validar lo que llega de un formulario: del usuario (RLS), no eliminada y activa. Al editar
 * un préstamo se acepta la que ya tenía (`currentId`) aunque se haya pagado, para poder guardar otros cambios.
 */
export async function resolveDebt(
  supabase: Client,
  id: string,
  currentId?: string | null,
): Promise<DebtOption | null> {
  const { data } = await supabase
    .from('debts')
    .select(`${COLUMNS}, deleted_at`)
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  if (data.id !== currentId && (data.deleted_at || data.status !== 'active')) return null;
  return toOption(data);
}
