'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@flowfinance/ui';
import { HIDE_AMOUNTS_KEY, HIDE_CLASS, MARKED_CLASS } from '@/lib/privacy/amounts';
import { watchAmounts } from '@/lib/privacy/mark';

const listeners = new Set<() => void>();

const isHidden = () => document.documentElement.classList.contains(HIDE_CLASS);

function apply(hidden: boolean) {
  document.documentElement.classList.toggle(HIDE_CLASS, hidden);
  listeners.forEach((notify) => notify());
}

function setHidden(hidden: boolean) {
  try {
    localStorage.setItem(HIDE_AMOUNTS_KEY, hidden ? '1' : '0');
  } catch {
    // Sin almacenamiento (navegación privada) vale solo mientras la página esté abierta.
  }
  apply(hidden);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  // Si se cambia en otra pestaña, esta lo sigue.
  const onStorage = (e: StorageEvent) => {
    if (e.key === HIDE_AMOUNTS_KEY) apply(e.newValue === '1');
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', onStorage);
  };
}

const useHidden = () => useSyncExternalStore(subscribe, isHidden, () => false);

/** Va una vez en la app: mientras estén ocultos, busca y marca los montos en pantalla. */
export function HideAmountsMarker() {
  const hidden = useHidden();

  useLayoutEffect(() => {
    if (!hidden) return;
    const stop = watchAmounts(document.body);
    document.documentElement.classList.add(MARKED_CLASS);
    return () => {
      stop();
      document.documentElement.classList.remove(MARKED_CLASS);
    };
  }, [hidden]);

  return null;
}

/** «row» es la fila del menú; «icon», el botón de la barra del teléfono. */
export function HideAmountsButton({
  variant = 'row',
  collapsed,
}: {
  variant?: 'row' | 'icon';
  collapsed?: boolean;
}) {
  const hidden = useHidden();
  const label = hidden ? 'Mostrar montos' : 'Ocultar montos';
  const Icon = hidden ? EyeOff : Eye;

  return (
    <button
      type="button"
      onClick={() => setHidden(!hidden)}
      aria-label={label}
      aria-pressed={hidden}
      title={label}
      className={cn(
        'text-muted-foreground transition-all duration-150 hover:bg-muted hover:text-foreground',
        variant === 'icon'
          ? 'rounded-lg p-2 active:scale-90'
          : 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm active:scale-[0.98]',
      )}
    >
      <Icon
        className={variant === 'icon' ? 'h-5 w-5' : 'h-[18px] w-[18px] flex-shrink-0'}
        aria-hidden="true"
      />
      {variant === 'row' && !collapsed && <span>{label}</span>}
    </button>
  );
}
