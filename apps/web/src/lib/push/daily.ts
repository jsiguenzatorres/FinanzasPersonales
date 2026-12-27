import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { addDays, todayIn } from '@flowfinance/shared/utils';
import { readCalendarEvents } from '@/lib/calendar/aggregate';
import { REPEAT_KINDS } from '@/lib/repeats/build';
import { buildNotice, mutedKinds, type BudgetLine } from './notice';
import { pushConfig, sendPush, type Notice, type PushConfig, type SendPush } from './send';
import { fromToken } from './subscription';

type Client = SupabaseClient<Database>;

/** Lo más lejos que se avisa (ver `notice.ts`). */
const DAYS_AHEAD = 3;
const PAGE = 1000;
const AT_ONCE = 5;
const MAX_PER_PERSON = 10;
/** La tarea diaria tiene un minuto y también manda los correos del mes. */
const TIME_LIMIT_MS = 12_000;

/**
 * Las categorías del presupuesto vigente que están cerca del límite o ya lo gastaron y de las que aún no se avisó.
 * Cada nivel se avisa una vez: lo ya dicho queda en `metadata.budget` de los avisos enviados.
 */
async function loadBudgetNews(admin: Client, userId: string, today: string) {
  const none = { lines: [] as BudgetLine[], keys: [] as string[] };
  const { data: budget } = await admin
    .from('budgets')
    .select('id, period_start')
    .eq('user_id', userId)
    .lte('period_start', today)
    .gte('period_end', today)
    .maybeSingle();
  if (!budget) return none;
  const { data: categories } = await admin
    .from('budget_categories')
    .select('id, status, categories(name)')
    .eq('budget_id', budget.id)
    .in('status', ['warning', 'over']);
  if (!categories?.length) return none;
  const { data: sent, error } = await admin
    .from('notifications')
    .select('metadata')
    .eq('user_id', userId)
    .eq('channel', 'push')
    .eq('status', 'sent')
    .gte('created_at', budget.period_start);
  // Sin saber qué se dijo ya, mejor callar que repetirlo cada mañana.
  if (error) return none;
  const told = new Set(
    sent.flatMap(({ metadata }) =>
      metadata && typeof metadata === 'object' && 'budget' in metadata
        ? (metadata.budget as string[])
        : [],
    ),
  );
  for (const { id, status, categories: category } of categories) {
    // Quien ya supo que lo gastó todo no necesita que después le digan que va cerca.
    if (status === 'on_track' || !status || told.has(`${id}:${status}`) || told.has(`${id}:over`))
      continue;
    none.lines.push({ name: category?.name ?? 'una categoría', status });
    none.keys.push(`${id}:${status}`);
  }
  return none;
}

/** Corre con la llave de servicio, que ve a todos los usuarios: cada lectura filtra por `userId`. */
export async function loadNotice(
  admin: Client,
  userId: string,
  today: string,
): Promise<{ notice: Notice; budgetKeys: string[] } | null> {
  const plans = admin
    .from('cc_installment_plans')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .then(({ data }) => data ?? []);
  const [events, { data: repeats }, { data: settings }, budget] = await Promise.all([
    readCalendarEvents(admin, userId, today, addDays(today, DAYS_AHEAD), { plans }),
    admin
      .from('recurrings')
      .select('name')
      .eq('user_id', userId)
      .eq('is_active', true)
      .eq('auto_create', false)
      .in('kind', REPEAT_KINDS)
      .eq('next_run_date', today),
    admin.from('user_settings').select('notif_channels').eq('user_id', userId).maybeSingle(),
    loadBudgetNews(admin, userId, today),
  ]);
  const muted = mutedKinds(settings?.notif_channels);
  const notice = buildNotice(
    today,
    events,
    (repeats ?? []).map((r) => r.name),
    muted,
    budget.lines,
  );
  return notice && { notice, budgetKeys: muted.includes('budget') ? [] : budget.keys };
}

type Device = Pick<
  Database['public']['Tables']['devices']['Row'],
  'id' | 'user_id' | 'device_token'
>;

async function devicesByUser(admin: Client): Promise<Map<string, Device[]>> {
  const byUser = new Map<string, Device[]>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('devices')
      .select('id, user_id, device_token')
      .eq('platform', 'web')
      .eq('push_enabled', true)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error('No se pudieron leer los dispositivos.');
    for (const device of data) {
      const list = byUser.get(device.user_id);
      if (list) list.push(device);
      else byUser.set(device.user_id, [device]);
    }
    if (data.length < PAGE) return byUser;
  }
}

/** Manda el aviso a los dispositivos de una persona y olvida los que ya no lo reciben. */
export async function deliver(
  client: Client,
  devices: readonly Device[],
  notice: Notice,
  config: PushConfig,
  send: SendPush = sendPush,
): Promise<number> {
  const results = await Promise.all(
    devices.slice(0, MAX_PER_PERSON).map(async (device) => {
      const subscription = fromToken(device.device_token);
      const result = subscription ? await send(config, subscription, notice) : 'gone';
      if (result === 'gone') await client.from('devices').delete().eq('id', device.id);
      return result;
    }),
  );
  return results.filter((result) => result === 'sent').length;
}

/**
 * Un aviso al día por persona, solo si hay algo que avisar. Lo llama el cron de la mañana; si corre dos veces, el
 * registro en `notifications` evita repetirlo. No usa inteligencia artificial.
 */
export async function sendDailyNotices(
  admin: Client,
  {
    now = new Date(),
    send = sendPush,
    config = pushConfig(),
  }: { now?: Date; send?: SendPush; config?: PushConfig | null } = {},
) {
  const result = { sent: 0, failed: 0, nothing: 0, pending: 0 };
  if (!config) return result;
  const deadline = Date.now() + TIME_LIMIT_MS;
  const today = todayIn(null, now);
  const byUser = await devicesByUser(admin);

  const notify = async (userId: string, devices: Device[]) => {
    const { data: already, error } = await admin
      .from('notifications')
      .select('id')
      .eq('user_id', userId)
      .eq('channel', 'push')
      .contains('metadata', { day: today })
      .limit(1);
    if (error) return void result.failed++;
    if (already.length > 0) return void result.nothing++;

    const found = await loadNotice(admin, userId, today);
    if (!found) return void result.nothing++;
    const { notice, budgetKeys } = found;
    const { data: row } = await admin
      .from('notifications')
      .insert({
        user_id: userId,
        channel: 'push',
        kind: 'bill_due',
        title: notice.title,
        body: notice.body,
        action_url: notice.url,
        metadata: { day: today, budget: budgetKeys },
      })
      .select('id')
      .single();
    if (!row) return void result.failed++;

    const ok = (await deliver(admin, devices, notice, config, send)) > 0;
    await admin
      .from('notifications')
      .update(ok ? { status: 'sent', sent_at: now.toISOString() } : { status: 'failed' })
      .eq('id', row.id);
    result[ok ? 'sent' : 'failed']++;
  };

  const queue = [...byUser];
  while (queue.length > 0 && Date.now() < deadline) {
    await Promise.all(
      queue.splice(0, AT_ONCE).map(([userId, devices]) =>
        notify(userId, devices).catch((error) => {
          console.error(
            '[avisos] error con un usuario:',
            error instanceof Error ? error.message : error,
          );
          result.failed++;
        }),
      ),
    );
  }
  result.pending = queue.length;
  return result;
}
