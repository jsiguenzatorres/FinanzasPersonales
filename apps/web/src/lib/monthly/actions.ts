'use server';

import { revalidatePath } from 'next/cache';
import { loadStatementLoans } from '@/lib/statements/load';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isPlusLocked } from '@/lib/plans/access';

export type MailSwitch =
  | { kind: 'statements' }
  | { kind: 'report' }
  /** Una persona, por el id de uno de sus préstamos. */
  | { kind: 'person'; loanId: string };

/** Enciende o apaga un envío mensual. Falso si no se pudo. */
export async function setMonthlyMailAction(target: MailSwitch, enabled: boolean): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || typeof enabled !== 'boolean') return false;
  // Apagar se puede siempre; encender el envío a quienes deben es de Plus.
  if (enabled && target.kind !== 'report' && (await isPlusLocked(supabase))) return false;

  if (target.kind === 'person') {
    const loans = await loadStatementLoans(supabase, user.id).catch(() => []);
    const email = loans.find((loan) => loan.id === target.loanId)?.email;
    if (!email) return false;
    const { error: created } = await supabase
      .from('statement_recipients')
      .upsert(
        { user_id: user.id, email, enabled },
        { onConflict: 'user_id,email', ignoreDuplicates: true },
      );
    const { error } = await supabase
      .from('statement_recipients')
      .update({ enabled })
      .eq('user_id', user.id)
      .eq('email', email);
    if (created || error) return false;
  } else {
    const { error } = await supabase
      .from('user_settings')
      .update(
        target.kind === 'report'
          ? { send_monthly_report: enabled }
          : { send_debtor_statements: enabled },
      )
      .eq('user_id', user.id);
    if (error) return false;
  }
  revalidatePath('/app/configuracion/correos');
  return true;
}
