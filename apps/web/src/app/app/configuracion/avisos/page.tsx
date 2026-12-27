import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import { NoticeSettings } from '@/components/settings/notice-settings';
import { SubmitButton } from '@/components/submit-button';
import { removeDeviceAction, saveNoticeKindsAction } from '@/lib/push/actions';
import { thisDeviceId } from '@/lib/push/device';
import { mutedKinds, NOTICE_KINDS, NOTICE_LABELS } from '@/lib/push/notice';
import { pushConfig } from '@/lib/push/send';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function NoticesPage() {
  const config = pushConfig();
  const supabase = await createSupabaseServerClient();
  const [{ data }, current, { data: settings }] = await Promise.all([
    supabase
      .from('devices')
      .select('id, name, created_at')
      .eq('platform', 'web')
      .order('created_at', { ascending: false }),
    thisDeviceId(),
    supabase.from('user_settings').select('notif_channels').maybeSingle(),
  ]);
  const muted = mutedKinds(settings?.notif_channels);
  const devices = data ?? [];
  const others = devices.filter((device) => device.id !== current);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Avisos en el teléfono</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Un aviso por la mañana, aunque no abras la app. Si no hay nada pendiente, no llega nada.
        </p>
      </div>

      {config ? (
        <NoticeSettings
          publicKey={config.publicKey}
          registered={devices.some((device) => device.id === current)}
        />
      ) : (
        <Card>
          <CardContent className="py-5 text-sm">Todavía no están disponibles.</CardContent>
        </Card>
      )}

      <section className="space-y-2 text-sm">
        <h2 className="font-display text-lg">Qué te avisa</h2>
        <p className="text-muted-foreground">
          Quita la marca a lo que no quieras recibir. Vale para todos tus dispositivos.
        </p>
        <form action={saveNoticeKindsAction} key={muted.join()} className="space-y-3">
          {NOTICE_KINDS.map((kind) => (
            <label key={kind} className="flex items-start gap-3">
              <input
                type="checkbox"
                name="kind"
                value={kind}
                defaultChecked={!muted.includes(kind)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>{NOTICE_LABELS[kind]}</span>
            </label>
          ))}
          <SubmitButton size="sm">Guardar</SubmitButton>
        </form>
        <p className="text-muted-foreground">
          Como se ven con el teléfono bloqueado, no muestran montos ni nombres de personas.
        </p>
      </section>

      {others.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg">Otros dispositivos que los reciben</h2>
          <Card>
            <CardContent className="divide-y divide-border py-2">
              {others.map((device) => (
                <form
                  key={device.id}
                  action={removeDeviceAction}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <input type="hidden" name="device_id" value={device.id} />
                  <div className="min-w-0">
                    <p className="font-medium">{device.name ?? 'Otro dispositivo'}</p>
                    <p className="text-sm text-muted-foreground">
                      Desde el{' '}
                      {new Date(device.created_at).toLocaleDateString('es-SV', {
                        dateStyle: 'medium',
                        timeZone: 'America/El_Salvador',
                      })}
                    </p>
                  </div>
                  <SubmitButton variant="outline" size="sm">
                    Quitar
                  </SubmitButton>
                </form>
              ))}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
