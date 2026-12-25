import { sendMonthlyMail } from './mail';
import { sendOwnReports } from './own-reports';
import type { Admin, MonthlyResult, MonthlyRun } from './run';
import { sendDebtorStatements } from './statements';

/** La tarea diaria tiene un minuto y antes envía los recordatorios. */
const TIME_LIMIT_MS = 35_000;
/** Resend acepta 2 correos por segundo en el plan gratuito. */
const PAUSE_MS = 600;

const FAILED = { error: true } as const;

/** Los correos del mes que terminó. Si algo falla no afecta a los recordatorios, y lo que falte sale al día siguiente. */
export async function sendMonthlyMails(
  admin: Admin,
  now = new Date(),
): Promise<Record<'statements' | 'reports', MonthlyResult | typeof FAILED>> {
  const limit = Date.now() + TIME_LIMIT_MS;
  const run: MonthlyRun = {
    admin,
    now,
    send: sendMonthlyMail,
    hasTime: () => Date.now() < limit,
    pause: () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)),
  };
  return {
    statements: await sendDebtorStatements(run).catch(() => FAILED),
    reports: await sendOwnReports(run).catch(() => FAILED),
  };
}
