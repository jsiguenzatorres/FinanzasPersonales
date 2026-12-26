import Link from 'next/link';
import { PasskeySettings } from '@/components/settings/passkey-settings';
import { SecondStepSettings } from '@/components/settings/second-step-settings';
import { passkeysEnabled } from '@/lib/auth/passkeys';
import { captchaSiteKey } from '@/lib/captcha/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function SecurityPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const devices = (user?.factors ?? [])
    .filter((factor) => factor.status === 'verified')
    .map((factor) => ({
      id: factor.id,
      name: factor.friendly_name || 'Dispositivo',
      since: factor.created_at,
    }));

  const passkeys = (await passkeysEnabled()) ? await supabase.auth.passkey.list() : null;

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Seguridad</h1>
      </div>

      {passkeys && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg">Entrar con huella o rostro</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Entra sin escribir tu correo ni tu contraseña, que seguirá sirviendo como siempre.
              {devices.length > 0 && ' El código de los dos pasos se seguirá pidiendo.'}
            </p>
          </div>
          {passkeys.error ? (
            <p role="alert" className="text-sm text-ff-red">
              No pudimos cargar tus dispositivos. Vuelve a abrir esta página en un momento.
            </p>
          ) : (
            <PasskeySettings
              captchaKey={captchaSiteKey()}
              devices={passkeys.data.map((passkey) => ({
                id: passkey.id,
                name: passkey.friendly_name || 'Dispositivo',
                since: passkey.created_at,
                lastUsed: passkey.last_used_at ?? null,
              }))}
            />
          )}
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-lg">Verificación en dos pasos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Al entrar, pide además un código que solo ves en tu teléfono.
          </p>
        </div>
        <SecondStepSettings devices={devices} />
      </section>
    </div>
  );
}
