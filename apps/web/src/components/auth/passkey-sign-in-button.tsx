'use client';

import { useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Fingerprint } from 'lucide-react';
import { Button } from '@flowfinance/ui';
import { finishPasskeySignInAction, startPasskeySignInAction } from '@/lib/auth/passkey-actions';
import { askPasskey, explainBrowserError, supportsPasskeys } from '@/lib/auth/webauthn';

/**
 * Entrar sin escribir correo ni contraseña. Va DENTRO del <form> de inicio de sesión para reutilizar la casilla del
 * CAPTCHA. No aparece si el navegador no sabe hacerlo.
 */
export function PasskeySignInButton() {
  const { pending } = useFormStatus();
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setSupported(supportsPasskeys()), []);
  if (!supported) return null;

  const signIn = async (formData: FormData) => {
    setError(null);
    const start = await startPasskeySignInAction(formData);
    if (!start.ok) return setError(start.error);
    let credential;
    try {
      credential = await askPasskey(start.options);
    } catch (failure) {
      return setError(explainBrowserError(failure));
    }
    // Si sale bien, la acción lleva a la app y no devuelve nada.
    const result = await finishPasskeySignInAction({ challengeId: start.challengeId, credential });
    if (result) setError(result.error);
  };

  return (
    <div className="space-y-2">
      <Button
        type="submit"
        formAction={signIn}
        formNoValidate
        variant="outline"
        disabled={pending}
        className="w-full rounded-full border-landing-ink/20 bg-transparent text-landing-ink hover:bg-landing-ink/5 hover:text-landing-ink"
      >
        <Fingerprint className="mr-2 h-4 w-4" aria-hidden="true" />
        Entrar con huella o rostro
      </Button>
      {error && (
        <p role="alert" className="text-center text-sm text-landing-terracotta-deep">
          {error}
        </p>
      )}
    </div>
  );
}
