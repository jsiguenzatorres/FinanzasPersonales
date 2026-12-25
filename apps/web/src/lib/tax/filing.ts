import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { SV_TAX_FIRST_YEAR, daysBetween, svFilingDeadline } from '@flowfinance/shared/utils';

/** Fila de `tax_records` con la que el usuario dice que ya presentó la declaración de un año. */
export const FILED_PERIOD = 'declarada';

/** Desde el 1 de marzo: antes no todos los patronos han entregado la constancia de retención. */
const REMINDER_FROM = '03-01';
const URGENT_DAYS = 7;

export interface FilingReminder {
  /** El año que se declara, no el del plazo. */
  year: number;
  daysLeft: number;
}

/** Si hoy toca recordar la declaración del año anterior. */
export function filingWindow(today: string): FilingReminder | null {
  const year = Number(today.slice(0, 4)) - 1;
  const deadline = svFilingDeadline(year);
  if (year < SV_TAX_FIRST_YEAR || today.slice(5) < REMINDER_FROM || today > deadline) return null;
  return { year, daysLeft: daysBetween(today, deadline) };
}

/** Lo mismo, pero solo para quien vive en El Salvador, registró ingresos ese año y no ha dicho que ya declaró. */
export async function loadFilingReminder(
  supabase: SupabaseClient<Database>,
  userId: string,
  country: string | null | undefined,
  today: string,
): Promise<FilingReminder | null> {
  const reminder = filingWindow(today);
  if (!reminder || (country ?? 'SV') !== 'SV') return null;
  const [income, filed] = await Promise.all([
    supabase
      .from('income_entries')
      .select('id')
      .eq('user_id', userId)
      .eq('is_collected', true)
      .is('deleted_at', null)
      .gte('income_date', `${reminder.year}-01-01`)
      .lte('income_date', `${reminder.year}-12-31`)
      .limit(1),
    supabase
      .from('tax_records')
      .select('id')
      .eq('user_id', userId)
      .eq('fiscal_year', reminder.year)
      .eq('fiscal_period', FILED_PERIOD)
      .limit(1),
  ]);
  if (income.error || filed.error) return null;
  return income.data.length > 0 && filed.data.length === 0 ? reminder : null;
}

export function filingAlert({ year, daysLeft }: FilingReminder): { severity: 'warning' | 'critical'; title: string } {
  const when = daysLeft === 0 ? 'vence hoy' : daysLeft === 1 ? 'vence mañana' : `vence el 30 de abril, en ${daysLeft} días`;
  return {
    severity: daysLeft <= URGENT_DAYS ? 'critical' : 'warning',
    title: `Declaración de renta ${year}: ${when}`,
  };
}

export const filingMailNote = ({ year }: FilingReminder) =>
  `La declaración de renta de ${year} vence el 30 de abril. En Ingresos → Impuesto puedes ver si te toca declarar y qué comprobantes te faltan. Si ya la presentaste, márcalo ahí.`;
