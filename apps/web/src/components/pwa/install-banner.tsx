'use client';

import { Download, X } from 'lucide-react';
import { Button } from '@flowfinance/ui';
import { planInstall } from '@/lib/pwa/install';
import { useInstall } from './install-provider';
import { IosInstallSteps } from './ios-install-steps';

/**
 * Invitación a instalar NovaCashtera en la pantalla de inicio. Va dentro de /app (ya con sesión) y
 * solo aparece desde la segunda visita, una vez cada 14 días, y nunca si ya está instalada.
 * En celular se ancla sobre la barra inferior; en pantallas grandes queda en la esquina.
 */
export function InstallBanner() {
  const state = useInstall();
  if (!state.ready) return null;

  const plan = planInstall({
    installed: state.installed,
    ios: state.ios,
    hasNativePrompt: state.hasNativePrompt,
    dismissedRecently: state.dismissedRecently,
    engaged: state.engaged,
  });
  if (plan === 'none') return null;

  return (
    <aside
      role="region"
      aria-label="Instalar NovaCashtera"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 animate-fade-in-up rounded-2xl border border-border bg-card p-4 shadow-xl lg:inset-x-auto lg:bottom-4 lg:right-4 lg:w-96"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[10px] bg-primary/10">
          <Download className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base leading-tight">Instala NovaCashtera</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {plan === 'native'
              ? 'Ábrela desde tu pantalla de inicio, a pantalla completa y más rápido.'
              : 'Añádela a tu pantalla de inicio para abrirla como una app.'}
          </p>
        </div>
        <button
          type="button"
          onClick={state.dismiss}
          aria-label="Cerrar"
          className="-mr-1 -mt-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {plan === 'native' ? (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => void state.install()}>
            Instalar
          </Button>
          <Button size="sm" variant="ghost" onClick={state.dismiss}>
            Ahora no
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <IosInstallSteps />
          <Button size="sm" variant="ghost" onClick={state.dismiss}>
            Ahora no
          </Button>
        </div>
      )}
    </aside>
  );
}
