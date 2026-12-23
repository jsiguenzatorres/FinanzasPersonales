'use client';

import { Check, Smartphone } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { useInstall } from './install-provider';
import { IosInstallSteps } from './ios-install-steps';

/**
 * Tarjeta fija de Perfil para instalar la app cuando la persona quiera (la invitación flotante
 * aparece una vez y se puede cerrar; esta siempre está). Sirve para celular, tablet y escritorio.
 */
export function InstallCard() {
  const state = useInstall();
  if (!state.ready) return null;

  return (
    <Card className="animate-fade-in-up">
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
          {state.installed ? (
            <Check className="h-5 w-5 text-ff-green" aria-hidden="true" />
          ) : (
            <Smartphone className="h-5 w-5 text-ff-green" aria-hidden="true" />
          )}
        </div>
        <CardTitle className="text-base">Instalar la app</CardTitle>
        <CardDescription>
          {state.installed
            ? 'NovaCashtera ya está instalada en este dispositivo.'
            : 'Ábrela desde tu pantalla de inicio, a pantalla completa, en tu celular o tablet.'}
        </CardDescription>
      </CardHeader>

      {!state.installed && (
        <CardContent>
          {state.ios ? (
            <IosInstallSteps />
          ) : state.hasNativePrompt ? (
            <Button onClick={() => void state.install()}>Instalar app</Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Abre NovaCashtera en Chrome (Android) y, en el menú <b className="font-medium text-foreground">⋮</b>, elige{' '}
              <b className="font-medium text-foreground">Instalar app</b> o{' '}
              <b className="font-medium text-foreground">Añadir a pantalla de inicio</b>. Si ya la instalaste, ábrela
              desde su ícono.
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
