import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { previousLeftover, previousMonthStart } from './rollover';

export function monthName(date: string): string {
  return new Intl.DateTimeFormat('es-SV', { month: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  );
}

/** Lo que las pantallas necesitan para ofrecer sumar el sobrante. `null` si no hay mes anterior que ofrecer. */
export async function loadCarryOption(
  supabase: SupabaseClient<Database>,
  userId: string,
  monthStart: string,
  currency: string,
  checked: boolean,
) {
  try {
    const leftover = await previousLeftover(supabase, userId, monthStart, currency);
    if (!leftover) return null;
    return {
      month: monthName(previousMonthStart(monthStart)),
      byCategory: Object.fromEntries(leftover),
      checked,
    };
  } catch {
    return null;
  }
}
