import { Mail } from 'lucide-react';
import { requestPortalAccessAction } from '@/lib/portal/actions';
import { AuthShell } from '@/components/auth-shell';
import { AuthField } from '@/components/auth-field';
import { CaptchaField } from '@/components/captcha/captcha-field';
import { LegalLinks } from '@/components/legal/legal-links';
import { SubmitButton } from '@/components/submit-button';

export const dynamic = 'force-dynamic';

export default function PortalLoginPage() {
  return (
    <AuthShell
      title="Consulta tu préstamo"
      subtitle="Escribe el correo donde te registraron y te mandamos un enlace de acceso"
      footer={
        <div className="mt-6 space-y-2 text-center text-xs text-landing-ink-soft">
          <p>Solo puedes ver los préstamos registrados con este correo.</p>
          <LegalLinks />
        </div>
      }
    >
      <form action={requestPortalAccessAction} className="space-y-4">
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
        <CaptchaField />
        <SubmitButton className="w-full rounded-full bg-landing-terracotta text-landing-cream hover:bg-landing-terracotta-deep">
          Enviar enlace de acceso
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
