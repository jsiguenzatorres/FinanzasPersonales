'use client';

import { useEffect, useState, useTransition } from 'react';
import { BellRing } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { useInstall } from '@/components/pwa/install-provider';
import { IosInstallSteps } from '@/components/pwa/ios-install-steps';
import { disableNoticesAction, enableNoticesAction, testNoticeAction } from '@/lib/push/actions';

type Status = 'checking' | 'unsupported' | 'blocked' | 'off' | 'on';

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function readStatus(registered: boolean): Promise<Status> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window))
    return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (!registered || Notification.permission !== 'granted') return 'off';
  return (await currentSubscription()) ? 'on' : 'off';
}

/** Activa o apaga los avisos en el dispositivo donde se abre. */
export function NoticeSettings({
  publicKey,
  registered,
}: {
  publicKey: string;
  /** El servidor tiene guardado este navegador. */
  registered: boolean;
}) {
  const { ready, ios, installed } = useInstall();
  const [status, setStatus] = useState<Status>('checking');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    readStatus(registered)
      .catch(() => 'off' as const)
      .then(setStatus);
  }, [registered]);

  const enable = () =>
    startTransition(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setStatus(permission === 'denied' ? 'blocked' : 'off');
          return;
        }
        await navigator.serviceWorker.register('/sw.js');
        const registration = await navigator.serviceWorker.ready;
        // Siempre una nueva: la que haya pudo quedar de otra persona que usó este teléfono.
        await (await registration.pushManager.getSubscription())?.unsubscribe();
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: publicKey,
        });
        const result = await enableNoticesAction(subscription.toJSON());
        if (!result.ok) {
          await subscription.unsubscribe();
          toast.error(result.error);
          return;
        }
        setStatus('on');
        toast.success('Listo. Te mandamos un aviso de prueba.');
      } catch {
        toast.error('No se pudieron activar los avisos en este navegador.');
      }
    });

  const disable = () =>
    startTransition(async () => {
      try {
        const result = await disableNoticesAction();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setStatus('off');
        await (await currentSubscription())?.unsubscribe();
      } catch {
        toast.error('No se pudo apagar. Inténtalo de nuevo.');
      }
    });

  const test = () =>
    startTransition(async () => {
      const result = await testNoticeAction().catch(() => null);
      if (result?.ok) toast.success('Enviado. Debe llegar en unos segundos.');
      else toast.error(result?.error ?? 'No se pudo enviar. Inténtalo de nuevo.');
    });

  if (!ready || status === 'checking') return <Card className="h-28 animate-pulse" />;

  return (
    <Card>
      <CardContent className="space-y-4 py-5" aria-live="polite">
        <div className="flex items-start gap-3">
          <BellRing
            className={`mt-0.5 h-5 w-5 shrink-0 ${status === 'on' ? 'text-ff-green' : 'text-muted-foreground'}`}
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">
              {status === 'on' ? 'Activados en este dispositivo' : 'Apagados en este dispositivo'}
            </p>
            {status === 'on' && (
              <p className="text-sm text-muted-foreground">
                Si cierras sesión, este dispositivo deja de recibirlos.
              </p>
            )}
          </div>
        </div>

        {status === 'unsupported' &&
          (ios && !installed ? (
            <div className="space-y-3 text-sm">
              <p>
                En iPhone y iPad primero hay que instalar la app. Después ábrela desde su ícono y
                vuelve a esta pantalla.
              </p>
              <IosInstallSteps />
            </div>
          ) : (
            <p className="text-sm">
              Este navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari
              actualizado.
            </p>
          ))}

        {status === 'blocked' && (
          <p className="text-sm">
            Los bloqueaste antes. Abre los ajustes de notificaciones de tu teléfono o navegador,
            permite las de NovaCashtera y recarga esta pantalla.
          </p>
        )}

        {status === 'off' && (
          <Button onClick={enable} disabled={pending}>
            {pending ? 'Activando…' : 'Activar avisos'}
          </Button>
        )}

        {status === 'on' && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={test} disabled={pending}>
              Enviar uno de prueba
            </Button>
            <Button variant="ghost" onClick={disable} disabled={pending}>
              Apagar
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
