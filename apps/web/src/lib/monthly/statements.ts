import { readAllPages } from '@/lib/read-all-pages';
import { MAX_REMINDERS_PER_LENDER_PER_RUN } from '@/lib/reminders/limits';
import { buildUnsubscribeUrl } from '@/lib/reminders/unsubscribe';
import { loadStatementLoans } from '@/lib/statements/load';
import { statementReport } from '@/lib/statements/report';
import {
  buildStatement,
  worthSending,
  type Statement,
  type StatementLoan,
} from '@/lib/statements/statement';
import { readAsOwner } from '@/lib/supabase/as-owner';
import { pdfAttachment } from './mail';
import { monthToSend, type MonthlyPeriod } from './period';
import { logMail, type Admin, type MonthlyResult, type MonthlyRun } from './run';
import { statementMail } from './statement-mail';
import { todayIn } from '@flowfinance/shared/utils';
import { locksOn, plusLocked } from '@/lib/plans/access';

export interface StatementToSend {
  email: string;
  statement: Statement;
}

/**
 * A quién se le envía: un estado por correo y solo con los préstamos que tienen ESE correo, que son los que la persona
 * ya puede consultar en el portal. Un préstamo sin correo podría ser de otra persona con el mismo nombre. No se escribe
 * a quien tiene apagados los avisos de todos sus préstamos, ni al propio usuario.
 */
export function statementsToSend(
  loans: readonly StatementLoan[],
  cut: string,
  ownEmail: string,
): StatementToSend[] {
  const byEmail = new Map<string, StatementLoan[]>();
  for (const loan of loans) {
    if (!loan.email || loan.email === ownEmail.trim().toLowerCase()) continue;
    byEmail.set(loan.email, [...(byEmail.get(loan.email) ?? []), loan]);
  }
  return [...byEmail]
    .filter(([, own]) => own.some((loan) => loan.reminders))
    .map(([email, own]) => ({ email, statement: buildStatement(own[0]!.person, own, cut) }))
    .filter(({ statement }) => worthSending(statement));
}

/** Los usuarios que tienen a alguien con correo, sin repetir. */
async function lenderIds(admin: Admin): Promise<string[]> {
  const [family, portfolio] = await Promise.all([
    readAllPages<{ user_id: string }>((from, to) =>
      admin
        .from('family_loans')
        .select('user_id')
        .not('person_email', 'is', null)
        .neq('status', 'written_off')
        .order('id')
        .range(from, to),
    ),
    readAllPages<{ user_id: string }>((from, to) =>
      admin
        .from('loan_portfolio')
        .select('user_id')
        .not('borrower_email', 'is', null)
        .neq('status', 'written_off')
        .is('deleted_at', null)
        .order('id')
        .range(from, to),
    ),
  ]);
  return [...new Set([...family, ...portfolio].map((row) => row.user_id))].sort();
}

/** Envía a cada persona su estado de cuenta del mes que terminó. Un error con un usuario no detiene a los demás. */
export async function sendDebtorStatements(run: MonthlyRun): Promise<MonthlyResult> {
  const result: MonthlyResult = { sent: 0, failed: 0, pending: false };
  for (const userId of await lenderIds(run.admin)) {
    if (!run.hasTime()) return { ...result, pending: true };
    try {
      await sendForLender(run, userId, result);
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

async function sendForLender(
  run: MonthlyRun,
  userId: string,
  result: MonthlyResult,
): Promise<void> {
  const { admin } = run;
  const [{ data: owner }, { data: settings }] = await Promise.all([
    admin
      .from('users')
      .select('email, display_name, timezone, deleted_at, plan, plus_until, is_superadmin')
      .eq('id', userId)
      .maybeSingle(),
    admin
      .from('user_settings')
      .select('send_debtor_statements')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);
  const month = monthToSend(todayIn(owner?.timezone, run.now));
  if (!owner || owner.deleted_at || !settings?.send_debtor_statements || !month || plusLocked(owner, await locksOn(admin))) return;

  const loans = await loadStatementLoans(readAsOwner(admin, userId), userId);
  let budget = MAX_REMINDERS_PER_LENDER_PER_RUN;
  for (const { email, statement } of statementsToSend(loans, month.to, owner.email)) {
    if (budget === 0 || !run.hasTime()) {
      result.pending = true;
      return;
    }
    const recipientId = await reserve(admin, userId, email, month);
    if (!recipientId) continue;
    budget -= 1;

    // Desde aquí el mes está reservado: pase lo que pase, si el correo no sale hay que devolverlo.
    const error = await deliver(run, {
      email,
      statement,
      recipientId,
      lender: owner.display_name,
      lenderEmail: owner.email,
      period: month.period,
    }).catch((e: unknown) => (e instanceof Error ? e.message : 'Error desconocido'));
    if (error) {
      result.failed += 1;
      await admin
        .from('statement_recipients')
        .update({ last_sent_period: null })
        .eq('id', recipientId)
        .eq('last_sent_period', month.period);
    } else {
      result.sent += 1;
    }
    await logMail(admin, {
      userId,
      type: 'debtor_statement',
      entityId: recipientId,
      title: `Estado de cuenta enviado a ${statement.person}`,
      period: month.period,
      error,
    });
    await run.pause();
  }
}

/** Reserva el mes para esta persona. Null si ya se le envió, si pidió no recibirlo o si el usuario lo apagó. */
async function reserve(
  admin: Admin,
  userId: string,
  email: string,
  { period }: MonthlyPeriod,
): Promise<string | null> {
  const created = await admin
    .from('statement_recipients')
    .upsert({ user_id: userId, email }, { onConflict: 'user_id,email', ignoreDuplicates: true });
  if (created.error) throw new Error(created.error.message);
  const { data, error } = await admin
    .from('statement_recipients')
    .update({ last_sent_period: period })
    .eq('user_id', userId)
    .eq('email', email)
    .eq('enabled', true)
    .is('unsubscribed_at', null)
    .or(`last_sent_period.is.null,last_sent_period.lt.${period}`)
    .select('id');
  if (error) throw new Error(error.message);
  return data[0]?.id ?? null;
}

/** Devuelve el error, o null si salió. */
async function deliver(
  run: MonthlyRun,
  mail: StatementToSend & {
    recipientId: string;
    lender: string;
    lenderEmail: string;
    period: string;
  },
): Promise<string | null> {
  const unsubscribeUrl = buildUnsubscribeUrl('statement', mail.recipientId);
  if (!unsubscribeUrl) return 'No se pudo generar el enlace de baja';
  const sent = await run.send({
    to: mail.email,
    bcc: mail.lenderEmail,
    ...statementMail(mail.statement, mail.lender, unsubscribeUrl),
    unsubscribeUrl,
    attachment: await pdfAttachment(statementReport(mail.statement, mail.lender), run.now),
    idempotencyKey: `statement/${mail.recipientId}/${mail.period}`,
  });
  return sent.ok ? null : sent.reason;
}
