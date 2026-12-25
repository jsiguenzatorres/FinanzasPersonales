import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { AuthField } from '@/components/auth-field';
import { AuthShell } from '@/components/auth-shell';
import { SubmitButton } from '@/components/submit-button';
import { signOutAction } from '@/lib/auth/actions';
import { safePath } from '@/lib/auth/safe-path';
import { needsSecondStep } from '@/lib/auth/second-step';
import { verifySecondStepAction } from '@/lib/auth/second-step-actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Verificación en dos pasos' };

/** Segundo paso del inicio de sesión: el código de la aplicación del teléfono. */
export default async function SecondStepPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safePath((await searchParams).next);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!needsSecondStep(user, session?.access_token)) redirect(next);

  return (
    <AuthShell
      title="Escribe tu código"
      subtitle="Ábrelo en la aplicación de códigos de tu teléfono"
      footer={
        <form action={signOutAction} className="mt-6 text-center">
          <button
            type="submit"
            className="min-h-10 text-sm text-landing-terracotta hover:underline"
          >
            Entrar con otra cuenta
          </button>
        </form>
      }
    >
      <form action={verifySecondStepAction} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <AuthField
          id="code"
          name="code"
          label="Código de 6 números"
          icon={ShieldCheck}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          placeholder="000000"
        />
        <SubmitButton className="w-full rounded-full bg-landing-terracotta text-landing-cream hover:bg-landing-terracotta-deep">
          Continuar
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
