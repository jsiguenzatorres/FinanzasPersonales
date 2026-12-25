'use client';

import { useId, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { cn } from '@flowfinance/ui';
import { setMonthlyMailAction, type MailSwitch as Target } from '@/lib/monthly/actions';

/** Interruptor que guarda al tocarlo y vuelve atrás si no se pudo guardar. */
export function MailSwitch({
  target,
  label,
  description,
  enabled,
}: {
  target: Target;
  label: string;
  description?: React.ReactNode;
  enabled: boolean;
}) {
  const uid = useId();
  const [on, setOn] = useState(enabled);
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    const next = !on;
    setOn(next);
    startTransition(async () => {
      if (await setMonthlyMailAction(target, next).catch(() => false)) return;
      setOn(!next);
      toast.error('No se pudo guardar. Inténtalo de nuevo.');
    });
  };

  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p id={`${uid}-label`} className="break-words font-medium">
          {label}
        </p>
        {description && (
          <div id={`${uid}-help`} className="text-sm text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${uid}-label`}
        aria-describedby={description ? `${uid}-help` : undefined}
        disabled={pending}
        onClick={toggle}
        className="-mr-2 flex h-11 w-16 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'flex h-7 w-12 items-center rounded-full border p-0.5 transition-colors duration-150',
            on ? 'border-primary bg-primary' : 'border-muted-foreground/50 bg-muted',
          )}
        >
          <span
            className={cn(
              'h-5 w-5 rounded-full transition-transform duration-150',
              on ? 'translate-x-5 bg-primary-foreground' : 'bg-muted-foreground',
            )}
          />
        </span>
      </button>
    </div>
  );
}
