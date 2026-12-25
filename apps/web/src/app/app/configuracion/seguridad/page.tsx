import Link from 'next/link';
import { SecondStepSettings } from '@/components/settings/second-step-settings';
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Verificación en dos pasos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Además de tu contraseña, pide un código que solo ves en tu teléfono.
        </p>
      </div>
      <SecondStepSettings devices={devices} />
    </div>
  );
}
