'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  STORAGE_KEYS,
  isDismissedRecently,
  isEngaged,
  isIOS,
  readDismissal,
  readVisits,
} from '@/lib/pwa/install';

// `beforeinstallprompt` (Chrome, Edge, Samsung Internet) se dispara una sola vez y temprano: hay que
// capturarlo en la raíz de la app, no en la pantalla que lo muestra. Safari de iPhone/iPad no tiene
// este evento: allí se muestran los pasos de "Compartir → Añadir a pantalla de inicio".

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  /** Ya se leyó el entorno del navegador. Antes de eso no se pinta nada (evita desajustes de hidratación). */
  ready: boolean;
  /** Abierta como app instalada (no en una pestaña). */
  installed: boolean;
  ios: boolean;
  /** El navegador ofrece instalar con un solo toque. */
  hasNativePrompt: boolean;
  dismissedRecently: boolean;
  engaged: boolean;
  /** Abre el aviso nativo del navegador. Devuelve si la persona aceptó. */
  install: () => Promise<boolean>;
  /** "Ahora no": no se vuelve a invitar en 14 días. */
  dismiss: () => void;
}

const InstallContext = createContext<InstallState | null>(null);

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function safeGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Sin almacenamiento (modo privado estricto): solo dura esta sesión.
  }
}

export function InstallProvider({ children }: { children: ReactNode }) {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [dismissedRecently, setDismissedRecently] = useState(false);
  const [engaged, setEngaged] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0));
    setDismissedRecently(isDismissedRecently(readDismissal(safeGet(localStorage, STORAGE_KEYS.dismissedAt)), Date.now()));

    // Una visita = una sesión del navegador (pestaña o app abierta), no cada página.
    let visits = readVisits(safeGet(localStorage, STORAGE_KEYS.visits));
    if (safeGet(sessionStorage, STORAGE_KEYS.sessionCounted) === null) {
      visits += 1;
      safeSet(localStorage, STORAGE_KEYS.visits, String(visits));
      safeSet(sessionStorage, STORAGE_KEYS.sessionCounted, '1');
    }
    setEngaged(isEngaged(visits));
    setReady(true);

    const onPrompt = (e: Event) => {
      e.preventDefault(); // se muestra en el momento oportuno, no el mini-aviso automático del navegador
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMode = () => setInstalled(isStandalone());

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    mq?.addEventListener?.('change', onMode);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      mq?.removeEventListener?.('change', onMode);
    };
  }, []);

  const install = useCallback(async () => {
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null); // el evento solo sirve una vez
    return outcome === 'accepted';
  }, [event]);

  const dismiss = useCallback(() => {
    setDismissedRecently(true);
    safeSet(localStorage, STORAGE_KEYS.dismissedAt, String(Date.now()));
  }, []);

  const value = useMemo<InstallState>(
    () => ({ ready, installed, ios, hasNativePrompt: event !== null, dismissedRecently, engaged, install, dismiss }),
    [ready, installed, ios, event, dismissedRecently, engaged, install, dismiss],
  );

  return <InstallContext.Provider value={value}>{children}</InstallContext.Provider>;
}

export function useInstall(): InstallState {
  const ctx = useContext(InstallContext);
  if (!ctx) throw new Error('useInstall debe usarse dentro de <InstallProvider>');
  return ctx;
}
