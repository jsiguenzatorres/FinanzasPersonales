'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Fingerprint } from 'lucide-react';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { TurnstileWidget } from '@/components/captcha/turnstile-widget';
import { SubmitButton } from '@/components/submit-button';
import {
  finishPasskeyRegistrationAction,
  removePasskeyAction,
  startPasskeyRegistrationAction,
} from '@/lib/auth/passkey-actions';
import { createPasskey, explainBrowserError, supportsPasskeys } from '@/lib/auth/webauthn';

export interface PasskeyDevice {
  id: string;
  name: string;
  since: string;
  lastUsed: string | null;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('es-SV', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/El_Salvador',
  });

export function PasskeySettings({
  devices,
  captchaKey,
}: {
  devices: PasskeyDevice[];
  captchaKey: string | null;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [pending, startTransition] = useTransition();
  useEffect(() => setSupported(supportsPasskeys()), []);

  const add = async (formData: FormData) => {
    setError(null);
    const start = await startPasskeyRegistrationAction(formData);
    if (!start.ok) return setError(start.error);
    let credential;
    try {
      credential = await createPasskey(start.options);
    } catch (failure) {
      return setError(explainBrowserError(failure));
    }
    const result = await finishPasskeyRegistrationAction({
      challengeId: start.challengeId,
      credential,
    });
    if (!result.ok) return setError(result.error);
    setAdding(false);
    router.refresh();
  };

  const remove = (id: string) =>
    startTransition(async () => {
      setError(null);
      const result = await removePasskeyAction(id);
      if (!result.ok) return setError(result.error);
      setRemoving(null);
      router.refresh();
    });

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        {devices.length > 0 && (
          <ul className="divide-y divide-border">
            {devices.map((device) => (
              <li key={device.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
                <Fingerprint className="h-4 w-4 shrink-0 text-ff-green" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{device.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Desde el {day(device.since)}
                    {device.lastUsed && ` · último uso: ${day(device.lastUsed)}`}
                  </p>
                </div>
                {removing === device.id ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={pending}
                      onClick={() => remove(device.id)}
                    >
                      Sí, quitar
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => setRemoving(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Quitar ${device.name}`}
                    onClick={() => setRemoving(device.id)}
                  >
                    Quitar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {!supported ? (
          <p className="text-sm text-muted-foreground">
            Este navegador no permite entrar con huella o rostro. Ábrelo desde Chrome, Safari o
            Edge.
          </p>
        ) : adding ? (
          <form action={add} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="passkey-password">Primero, tu contraseña</Label>
              <Input
                id="passkey-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
              <p className="text-xs text-muted-foreground">
                Después, tu dispositivo te pedirá la huella, el rostro o el PIN con que lo
                desbloqueas.
              </p>
            </div>
            {captchaKey && <TurnstileWidget siteKey={captchaKey} />}
            <div className="flex flex-wrap gap-2">
              <SubmitButton>Continuar</SubmitButton>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAdding(false);
                  setError(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <Button
            type="button"
            variant={devices.length === 0 ? 'default' : 'outline'}
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            {devices.length === 0 ? 'Activar en este dispositivo' : 'Agregar otro dispositivo'}
          </Button>
        )}

        {error && (
          <p role="alert" className="text-sm text-ff-red">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Tu huella y tu rostro no salen de tu dispositivo: NovaCashtera no los recibe. Actívalo
          solo en dispositivos tuyos: cualquiera que pueda desbloquearlos podría entrar. Si pierdes
          uno, quítalo de aquí; cambiar la contraseña no lo quita.
        </p>
      </CardContent>
    </Card>
  );
}
