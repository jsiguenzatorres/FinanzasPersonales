import { shiftPeriod, todayIn } from '@flowfinance/shared/utils';
import { loadCommitments } from '@/lib/commitments/load';
import { loadPanelData } from '@/lib/dashboard/panel/load';
import { readAllPages } from '@/lib/read-all-pages';
import { buildUnsubscribeUrl } from '@/lib/reminders/unsubscribe';
import { loadStatementLoans } from '@/lib/statements/load';
import { readAsOwner } from '@/lib/supabase/as-owner';
import { filingMailNote, loadFilingReminder } from '@/lib/tax/filing';
import { pdfAttachment } from './mail';
import { hasMovements, monthlyReport, monthlyReportMail, monthlySummary } from './own-report';
import { monthToSend, type MonthlyPeriod } from './period';
import { logMail, type MonthlyResult, type MonthlyRun } from './run';

interface Reader {
  id: string;
  email: string;
  display_name: string;
  currency_default: string;
  country: string | null;
  timezone: string | null;
}

/** Envía a cada usuario el reporte del mes que terminó. Un error con uno no detiene a los demás. */
export async function sendOwnReports(run: MonthlyRun): Promise<MonthlyResult> {
  const { admin } = run;
  const result: MonthlyResult = { sent: 0, failed: 0, pending: false };
  const on = await readAllPages<{ user_id: string; monthly_report_period: string | null }>(
    (from, to) =>
      admin
        .from('user_settings')
        .select('user_id, monthly_report_period')
        .eq('send_monthly_report', true)
        .order('user_id')
        .range(from, to),
  );
  for (const settings of on) {
    if (!run.hasTime()) return { ...result, pending: true };
    const { data: user } = await admin
      .from('users')
      .select('id, email, display_name, currency_default, country, timezone, deleted_at')
      .eq('id', settings.user_id)
      .maybeSingle();
    const month = monthToSend(todayIn(user?.timezone, run.now));
    if (!user || user.deleted_at || !month) continue;
    if (settings.monthly_report_period && settings.monthly_report_period >= month.period) continue;
    try {
      const outcome = await sendReport(run, user, month);
      if (outcome === 'none') continue;
      result[outcome] += 1;
      await run.pause();
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

async function sendReport(
  run: MonthlyRun,
  user: Reader,
  month: MonthlyPeriod,
): Promise<'sent' | 'failed' | 'none'> {
  const { admin } = run;
  const owner = readAsOwner(admin, user.id);
  const currency = user.currency_default;
  const data = await loadPanelData(owner, user.id, currency, {
    from: shiftPeriod(month.from, 'month', -1),
    to: month.to,
  });
  if (!hasMovements({ data, month })) return 'none';
  const [loans, { groups: commitments }, filing] = await Promise.all([
    loadStatementLoans(owner, user.id),
    loadCommitments(owner, shiftPeriod(month.from, 'month', 1)),
    // Sin este dato el reporte sale igual.
    loadFilingReminder(owner, user.id, user.country, todayIn(user.timezone, run.now)).catch(() => null),
  ]);

  const { data: reserved, error: failure } = await admin
    .from('user_settings')
    .update({ monthly_report_period: month.period })
    .eq('user_id', user.id)
    .eq('send_monthly_report', true)
    .or(`monthly_report_period.is.null,monthly_report_period.lt.${month.period}`)
    .select('user_id');
  if (failure) throw new Error(failure.message);
  if (reserved.length === 0) return 'none';

  // Desde aquí el mes está reservado: pase lo que pase, si el correo no sale hay que devolverlo.
  const error = await deliver().catch((e: unknown) =>
    e instanceof Error ? e.message : 'Error desconocido',
  );
  if (error) {
    await admin
      .from('user_settings')
      .update({ monthly_report_period: null })
      .eq('user_id', user.id)
      .eq('monthly_report_period', month.period);
  }
  await logMail(admin, {
    userId: user.id,
    type: 'monthly_report',
    entityId: user.id,
    title: 'Tu reporte mensual',
    period: month.period,
    error,
  });
  return error ? 'failed' : 'sent';

  async function deliver(): Promise<string | null> {
    const unsubscribeUrl = buildUnsubscribeUrl('monthly_report', user.id);
    if (!unsubscribeUrl) return 'No se pudo generar el enlace de baja';
    const input = { data, loans, commitments, currency, month };
    const sent = await run.send({
      to: user.email,
      ...monthlyReportMail(
        monthlySummary(input),
        currency,
        user.display_name,
        unsubscribeUrl,
        filing ? filingMailNote(filing) : undefined,
      ),
      unsubscribeUrl,
      attachment: await pdfAttachment(monthlyReport(input), run.now),
      idempotencyKey: `monthly-report/${user.id}/${month.period}`,
    });
    return sent.ok ? null : sent.reason;
  }
}
