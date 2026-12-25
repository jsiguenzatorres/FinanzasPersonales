'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Smartphone } from 'lucide-react';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import {
  confirmSecondStepAction,
  removeSecondStepAction,
  startSecondStepAction,
} from '@/lib/auth/second-step-actions';

interface Device {
  id: string;
  name: string;
  since: string;
}

type Step =
  | { kind: 'idle' }
  | { kind: 'add'; factorId: string; qr: string; secret: string }
  | { kind: 'remove'; device: Device };

export function SecondStepSettings({ devices }: { devices: Device[] }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const go = (next: Step) => {
    setStep(next);
    setCode('');
    setError(null);
  };

  const start = () =>
    startTransition(async () => {
      const result = await startSecondStepAction();
      if (result.ok)
        go({ kind: 'add', factorId: result.factorId, qr: result.qr, secret: result.secret });
      else setError(result.error);
    });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (step.kind === 'idle') return;
    startTransition(async () => {
      const result =
        step.kind === 'add'
          ? await confirmSecondStepAction(step.factorId, code)
          : await removeSecondStepAction(step.device.id, code);
      if (!result.ok) return setError(result.error);
      go({ kind: 'idle' });
      router.refresh();
    });
  };

  const codeForm = (action: string) => (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="code">Código de 6 números</Label>
        <Input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          required
          placeholder="000000"
          className="max-w-40 font-mono"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-ff-red">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {action}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => go({ kind: 'idle' })}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );

  if (step.kind === 'add') {
    return (
      <Card>
        <CardContent className="space-y-5 py-6">
          <div>
            <p className="font-medium">1. Agrega NovaCashtera a tu aplicación de códigos</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Sirve Google Authenticator, Microsoft Authenticator o la de tu teléfono. Escanea el
              código:
            </p>
            {/* Fondo blanco también en modo oscuro: sin él, la cámara no lo lee. */}
            <img
              src={step.qr}
              alt="Código QR para tu aplicación"
              className="mt-3 h-48 w-48 rounded-lg bg-white p-2"
            />
            <p className="mt-3 text-sm text-muted-foreground">
              ¿Estás en ese mismo teléfono? Copia esta clave:
            </p>
            <p className="mt-1 select-all break-all font-mono text-sm">{step.secret}</p>
          </div>
          <div>
            <p className="mb-3 font-medium">2. Escribe el código que te muestra</p>
            {codeForm('Activar')}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (step.kind === 'remove') {
    return (
      <Card>
        <CardContent className="space-y-4 py-6">
          <p className="font-medium">Quitar {step.device.name}</p>
          <p className="text-sm text-muted-foreground">
            {devices.length === 1
              ? 'Es tu único dispositivo: tu cuenta volverá a pedir solo la contraseña.'
              : 'Ya no podrás entrar con los códigos de ese dispositivo.'}{' '}
            Confírmalo con un código vigente.
          </p>
          {codeForm('Quitar')}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="py-6">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className={`mt-0.5 h-5 w-5 shrink-0 ${devices.length > 0 ? 'text-ff-green' : 'text-muted-foreground'}`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{devices.length > 0 ? 'Activada' : 'Desactivada'}</p>
              {devices.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Protege tu cuenta aunque alguien averigüe tu contraseña.
                </p>
              )}
            </div>
          </div>

          {devices.length > 0 && (
            <ul className="mt-4 divide-y divide-border border-t border-border">
              {devices.map((device) => (
                <li key={device.id} className="flex items-center gap-3 py-3">
                  <Smartphone
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{device.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Desde el{' '}
                      {new Date(device.since).toLocaleDateString('es-SV', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                        timeZone: 'America/El_Salvador',
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => go({ kind: 'remove', device })}
                  >
                    Quitar
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm text-ff-red">
              {error}
            </p>
          )}
          {devices.length < 2 && (
            <Button
              type="button"
              variant={devices.length === 0 ? 'default' : 'outline'}
              className="mt-4"
              disabled={pending}
              onClick={start}
            >
              {devices.length === 0 ? 'Activar' : 'Agregar otro dispositivo'}
            </Button>
          )}
        </CardContent>
      </Card>
      {devices.length === 1 && (
        <p className="text-sm text-muted-foreground">
          Agrega un segundo dispositivo. Si pierdes el único que tienes, no podrás entrar por tu
          cuenta.
        </p>
      )}
    </div>
  );
}
