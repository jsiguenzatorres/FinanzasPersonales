import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { StatementLoan } from '@/lib/statements/statement';

export interface MonthlySettings {
  /** Enviar el estado de cuenta a quienes le deben. */
  statements: boolean;
  /** Recibir su propio reporte mensual. */
  report: boolean;
}

export interface Recipient {
  enabled: boolean;
  unsubscribed: boolean;
  /** AAAA-MM del último mes enviado. */
  lastSent: string | null;
}

/** Los interruptores del usuario y lo que se sabe de cada correo al que se le ha enviado. */
export async function loadMonthlySettings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ settings: MonthlySettings; recipients: Map<string, Recipient> }> {
  const [{ data: settings }, { data: recipients }] = await Promise.all([
    supabase
      .from('user_settings')
      .select('send_debtor_statements, send_monthly_report')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('statement_recipients')
      .select('email, enabled, unsubscribed_at, last_sent_period')
      .eq('user_id', userId),
  ]);
  return {
    settings: {
      statements: settings?.send_debtor_statements ?? false,
      report: settings?.send_monthly_report ?? false,
    },
    recipients: new Map(
      (recipients ?? []).map((row) => [
        row.email,
        {
          enabled: row.enabled,
          unsubscribed: row.unsubscribed_at !== null,
          lastSent: row.last_sent_period,
        },
      ]),
    ),
  };
}

export type MailStatus =
  | 'on'
  /** El usuario lo apagó para esta persona. */
  | 'off'
  /** La persona pidió no recibirlo: solo ella puede cambiarlo. */
  | 'unsubscribed'
  /** Los avisos de todos sus préstamos están apagados. */
  | 'muted';

/** Si a esta persona le llega su estado de cuenta, y si no, por qué. `loans`: los que tienen ese correo. */
export function mailStatus(
  loans: readonly StatementLoan[],
  recipient: Recipient | undefined,
): MailStatus {
  if (recipient?.unsubscribed) return 'unsubscribed';
  if (recipient && !recipient.enabled) return 'off';
  return loans.some((loan) => loan.reminders) ? 'on' : 'muted';
}
