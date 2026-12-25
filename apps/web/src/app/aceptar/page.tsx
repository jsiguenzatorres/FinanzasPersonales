import { redirect } from 'next/navigation';
import { ConsentFields } from '@/components/legal/consent-fields';
import { AuthShell } from '@/components/auth-shell';
import { SubmitButton } from '@/components/submit-button';
import { signOutAction } from '@/lib/auth/actions';
import { hasAccepted } from '@/lib/legal/acceptance';
import { acceptLegalAction } from '@/lib/legal/actions';
import { legalInfo } from '@/lib/legal/info';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function AcceptPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const info = legalInfo();
  if (!info || (await hasAccepted(supabase, user.id))) redirect('/app');

  return (
    <AuthShell
      title="Antes de continuar"
      subtitle="Publicamos la política de privacidad y los términos de uso"
      footer={
        <div className="mt-6 space-y-2 text-center text-xs text-landing-ink-soft">
          <p>Si no estás de acuerdo, escribe a {info.email} para pedir que borremos tu cuenta.</p>
          <form action={signOutAction}>
            <button type="submit" className="text-landing-terracotta hover:underline">
              Cerrar sesión
            </button>
          </form>
        </div>
      }
    >
      <form action={acceptLegalAction} className="space-y-4">
        <ConsentFields />
        <SubmitButton className="w-full rounded-full bg-landing-terracotta text-landing-cream hover:bg-landing-terracotta-deep">
          Aceptar y continuar
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
