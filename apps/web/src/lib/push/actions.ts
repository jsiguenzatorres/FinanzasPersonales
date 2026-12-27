'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { uuidSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { deliver } from './daily';
import { forgetThisDevice, rememberThisDevice, thisDeviceId } from './device';
import { NOTICE_KINDS } from './notice';
import { pushConfig, sendFirst, type Notice } from './send';
import { deviceName, readSubscription, toToken } from './subscription';

const PAGE = '/app/configuracion/avisos';
const MAX_DEVICES = 10;
const TEST_EVERY_MS = 15_000;

type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

const TEST_NOTICE: Notice = {
  title: 'Así te llegarán los avisos',
  body: 'Uno por la mañana, solo si tienes algo pendiente.',
  url: '/app',
  tag: 'prueba',
};

/** Registra este navegador y le manda un aviso de prueba: si no llega, es mejor saberlo ahora. */
export async function enableNoticesAction(value: unknown): Promise<Result> {
  const config = pushConfig();
  if (!config) return fail('Los avisos todavía no están disponibles.');
  const subscription = readSubscription(value);
  if (!subscription) return fail('Tu navegador no es compatible con los avisos.');

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail('Tu sesión terminó. Vuelve a entrar.');

  if (!(await sendFirst(config, subscription, TEST_NOTICE)))
    return fail('No se pudo enviar el aviso de prueba. Inténtalo de nuevo en un rato.');

  // La suscripción anterior de este mismo navegador, si la había, ya no sirve.
  await forgetThisDevice(supabase);
  const { data: others } = await supabase
    .from('devices')
    .select('id')
    .eq('user_id', user.id)
    .order('last_seen_at', { ascending: false });
  const extra = (others ?? []).slice(MAX_DEVICES - 1).map((device) => device.id);
  if (extra.length > 0) await supabase.from('devices').delete().in('id', extra);

  const { data: device, error } = await supabase
    .from('devices')
    .insert({
      user_id: user.id,
      device_token: toToken(subscription),
      platform: 'web',
      name: deviceName((await headers()).get('user-agent') ?? ''),
    })
    .select('id')
    .single();
  if (error) return fail('No se pudo guardar. Inténtalo de nuevo.');

  await rememberThisDevice(device.id);
  revalidatePath(PAGE);
  return { ok: true };
}

export async function disableNoticesAction(): Promise<Result> {
  const supabase = await createSupabaseServerClient();
  if (!(await forgetThisDevice(supabase))) return fail('No se pudo apagar. Inténtalo de nuevo.');
  revalidatePath(PAGE);
  return { ok: true };
}

export async function testNoticeAction(): Promise<Result> {
  const config = pushConfig();
  const id = await thisDeviceId();
  if (!config || !id) return fail('Activa primero los avisos en este dispositivo.');
  const supabase = await createSupabaseServerClient();
  // Se marca y se lee a la vez: tocar el botón muchas veces no manda muchos avisos.
  const { data: devices } = await supabase
    .from('devices')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', id)
    .lt('last_seen_at', new Date(Date.now() - TEST_EVERY_MS).toISOString())
    .select('id, user_id, device_token');
  if (!devices || devices.length === 0) return fail('Acabas de recibir uno. Espera unos segundos.');
  if ((await deliver(supabase, devices, TEST_NOTICE, config)) === 0) {
    revalidatePath(PAGE);
    return fail('No se pudo enviar. Apaga los avisos y vuelve a activarlos.');
  }
  return { ok: true };
}

/** Quitar otro dispositivo de la lista, por ejemplo un teléfono perdido. */
export async function removeDeviceAction(formData: FormData): Promise<void> {
  const id = uuidSchema.safeParse(formData.get('device_id'));
  if (!id.success) return;
  const supabase = await createSupabaseServerClient();
  await supabase.from('devices').delete().eq('id', id.data);
  revalidatePath(PAGE);
}

/** Qué avisos recibe la persona. Se guarda lo apagado: un tipo nuevo llega encendido. */
export async function saveNoticeKindsAction(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const on = formData.getAll('kind');
  const { data: settings } = await supabase
    .from('user_settings')
    .select('notif_channels')
    .eq('user_id', user.id)
    .maybeSingle();
  const current = settings?.notif_channels;
  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: user.id,
      notif_channels: {
        ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}),
        push_muted: NOTICE_KINDS.filter((kind) => !on.includes(kind)),
      },
    },
    { onConflict: 'user_id' },
  );
  revalidatePath(PAGE);
  redirect(
    error
      ? `${PAGE}?error=${encodeURIComponent('No se pudo guardar. Inténtalo de nuevo.')}`
      : `${PAGE}?message=${encodeURIComponent('Guardado.')}`,
  );
}
