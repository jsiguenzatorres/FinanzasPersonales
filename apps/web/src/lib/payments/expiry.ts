import type { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { expiryMail, sendPaymentMail, type SendPaymentMail } from './mail';

type Admin = ReturnType<typeof createSupabaseAdminClient>;

const DAY = 86_400_000;
const MAX_PER_RUN = 40;

/** Con cuántos días se avisa: 30 para periodos largos y 7 para un mes, donde 30 caería el mismo día de la compra. */
export const noticeDays = (months: number) => (months >= 3 ? 30 : 7);

/** Un correo por periodo, antes de que termine (lo llama el cron diario). */
export async function sendExpiryNotices(admin: Admin, now = new Date(), send: SendPaymentMail = sendPaymentMail) {
  const { data: users } = await admin
    .from('users')
    .select('id, email, display_name, plus_until')
    .eq('plan', 'free')
    .is('deleted_at', null)
    .gt('plus_until', now.toISOString())
    .lte('plus_until', new Date(now.getTime() + noticeDays(12) * DAY).toISOString())
    .order('plus_until');

  let sent = 0;
  let failed = 0;
  for (const user of users ?? []) {
    if (sent + failed >= MAX_PER_RUN) break;
    const { data: last } = await admin
      .from('plan_payments')
      .select('id, months, reminded_at')
      .eq('user_id', user.id)
      .is('refunded_at', null)
      .order('covers_until', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!last || last.reminded_at || !user.email) continue;
    if (new Date(user.plus_until!).getTime() - now.getTime() > noticeDays(last.months) * DAY) continue;

    const ok = await send({
      to: user.email,
      ...expiryMail({ name: user.display_name, until: user.plus_until! }),
      idempotencyKey: `plus-expiry:${last.id}`,
    });
    if (ok) {
      await admin.from('plan_payments').update({ reminded_at: now.toISOString() }).eq('id', last.id);
      sent++;
    } else {
      failed++;
    }
  }
  return { sent, failed };
}
