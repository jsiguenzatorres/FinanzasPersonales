'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@flowfinance/ui';

/** Fila de opciones que se desliza con el dedo; la elegida siempre queda a la vista. */
export function ChipRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = row.current;
    const active = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!container || !active) return;
    // Se mueve solo la fila: `scrollIntoView` también desplazaría la página.
    container.scrollTo({
      left: active.offsetLeft - (container.clientWidth - active.offsetWidth) / 2,
      behavior: 'smooth',
    });
  }, [value]);

  return (
    <div
      ref={row}
      role="group"
      aria-label={label}
      className="relative -mx-6 flex gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-150',
            option.value === value
              ? 'border-foreground bg-foreground text-background'
              : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
