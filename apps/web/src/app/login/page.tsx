import Link from 'next/link';
import { Mail, Lock } from 'lucide-react';
import { signInAction } from '@/lib/auth/actions';
import { AuthShell } from '@/components/auth-shell';
import { AuthField } from '@/components/auth-field';
import { PasskeySignInButton } from '@/components/auth/passkey-sign-in-button';
import { CaptchaField } from '@/components/captcha/captcha-field';
import { SubmitButton } from '@/components/submit-button';
import { passkeysEnabled } from '@/lib/auth/passkeys';

// La casilla del CAPTCHA depende de la configuración del servidor, que se lee al responder.
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registro?: string }>;
}) {
  const { registro } = await searchParams;
  const withPasskeys = await passkeysEnabled();
  return (
    <AuthShell
      title="Inicia sesión"
      subtitle="Accede a tu cuenta para continuar"
      footer={
        <p className="mt-6 text-center text-sm text-landing-ink-soft">
          ¿No tienes cuenta?{' '}
          <Link href="/signup" className="text-landing-terracotta hover:underline">
            Regístrate
          </Link>
        </p>
      }
    >

      {registro && (
        <div role="status" className="space-y-2 rounded-xl border border-landing-ink/15 bg-landing-ink/5 p-4 text-sm text-landing-ink">
          <p className="font-medium">Revisa tu correo</p>
          <p>Te enviamos un enlace para confirmar tu cuenta. Ábrelo antes de iniciar sesión. Mira también en correo no deseado.</p>
          <p>
            ¿No llega en unos minutos? Es posible que ya tuvieras una cuenta con ese correo:{' '}
            <Link href="/forgot-password" className="text-landing-terracotta underline">
              crea una contraseña nueva
            </Link>
            .
          </p>
        </div>
      )}

      <form action={signInAction} className="space-y-4">
        <AuthField
          id="email"
          name="email"
          type="email"
          label="Correo"
          icon={Mail}
          required
          autoComplete="email"
          placeholder="tu@correo.com"
        />
        <AuthField
          id="password"
          name="password"
          type="password"
          label="Contraseña"
          icon={Lock}
          required
          minLength={6}
          autoComplete="current-password"
          placeholder="••••••••"
        />
        <p className="-mt-1 text-right text-sm">
          <Link href="/forgot-password" className="text-landing-terracotta hover:underline">
            ¿Olvidaste tu contraseña?
          </Link>
        </p>
        <CaptchaField />
        <SubmitButton className="w-full rounded-full bg-landing-terracotta text-landing-cream hover:bg-landing-terracotta-deep">
          Iniciar sesión
        </SubmitButton>
        {withPasskeys && <PasskeySignInButton />}
      </form>
    </AuthShell>
  );
}
