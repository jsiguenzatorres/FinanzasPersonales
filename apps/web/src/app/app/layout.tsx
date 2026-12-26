import { redirect } from 'next/navigation';
import { needsSecondStep } from '@/lib/auth/second-step';
import { hasAccepted } from '@/lib/legal/acceptance';
import { legalInfo } from '@/lib/legal/info';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AppNav } from '@/components/app-nav';
import { InstallBanner } from '@/components/pwa/install-banner';
import { PlusLockedProvider } from '@/components/plus/plus-context';
import { locksOn, plusLocked } from '@/lib/plans/access';
import { AssistantFab } from '@/components/finn/assistant-fab';
import { AssistantLookProvider } from '@/components/finn/look-context';
import { HideAmountsMarker } from '@/components/privacy/hide-amounts';
import { lookFrom } from '@/lib/assistant/look';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Lo cierra el middleware; esto es la segunda barrera.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (needsSecondStep(user, session?.access_token)) {
    redirect('/verificar');
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('is_superadmin, plan, plus_until')
    .eq('id', user.id)
    .maybeSingle();

  // Invitado del portal del deudor: tiene sesión pero no perfil de NovaCashtera (el alta
  // lo omite a propósito). No debe ver el menú de la app ni sus pantallas vacías.
  // Solo si la consulta respondió sin error: un fallo momentáneo no debe sacar a nadie.
  if (!profile && !profileError) {
    redirect('/portal/dashboard');
  }

  // Con los textos publicados, la app se usa después de aceptar la versión vigente.
  if (profile && legalInfo() && (await hasAccepted(supabase, user.id)) === false) {
    redirect('/aceptar');
  }

  return (
    // Columna en celular/tablet (la barra superior móvil va arriba, a todo el ancho) y fila desde lg
    // (barra lateral + contenido). Sin flex-col, la barra móvil quedaba como una columna de 170 px a pantalla completa.
    <AssistantLookProvider look={lookFrom(user.user_metadata?.gender)}>
      <div className="flex min-h-screen flex-col lg:flex-row">
        <AppNav isSuperadmin={profile?.is_superadmin ?? false} />
        {/* El relleno de abajo deja que lo último de cada pantalla quede por encima del botón de MiCartera. */}
        <main data-private-scope="" className="min-w-0 flex-1 p-6 pb-40 lg:pb-24">
          <PlusLockedProvider locked={plusLocked(profile, await locksOn(supabase))}>{children}</PlusLockedProvider>
        </main>
        <AssistantFab />
        <InstallBanner />
        <HideAmountsMarker />
      </div>
    </AssistantLookProvider>
  );
}
