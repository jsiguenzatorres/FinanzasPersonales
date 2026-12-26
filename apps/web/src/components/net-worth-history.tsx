'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { historyOffsets, historyTicks, type HistoryPoint } from '@/lib/net-worth/history';

const HEIGHT = 180;

const day = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-SV', { ...options, timeZone: 'UTC' }).format(new Date(date));

/** Evolución del patrimonio: una línea, y al tocarla el detalle de esa fecha. */
export function NetWorthHistory({ points, currency }: { points: HistoryPoint[]; currency: string }) {
  const [selected, setSelected] = useState<number | null>(null);
  const active = Math.min(selected ?? points.length - 1, points.length - 1);
  const point = points[active]!;

  const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency });
  // La notación compacta de es-SV mezcla «K» y «k»; en el eje basta con miles.
  const axis = (value: number) => (Math.abs(value) >= 1000 ? `${value / 1000}k` : String(value));
  const ticks = historyTicks(points.map((p) => p.net));
  const bottom = ticks[0]!;
  const range = ticks[ticks.length - 1]! - bottom;
  const offsets = historyOffsets(points);
  const heightOf = (value: number) => ((value - bottom) / range) * 100;

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 100;
    let nearest = 0;
    offsets.forEach((offset, i) => {
      if (Math.abs(offset - x) < Math.abs(offsets[nearest]! - x)) nearest = i;
    });
    setSelected(nearest);
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    setSelected(Math.max(0, Math.min(points.length - 1, active + step)));
  }

  return (
    <div>
      <div className="min-h-14" aria-live="polite">
        <p className="text-xs text-muted-foreground">{day(point.date, { dateStyle: 'long' })}</p>
        <p className="font-mono text-lg font-medium">{money.format(point.net)}</p>
        <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>Activos {money.format(point.assets)}</span>
          <span>Pasivos {money.format(point.liabilities)}</span>
        </p>
      </div>

      <div className="mt-3 flex">
        <div
          className="relative w-12 shrink-0 text-right font-mono text-[11px] text-muted-foreground"
          style={{ height: HEIGHT }}
          aria-hidden="true"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-2 translate-y-1/2 leading-none"
              style={{ bottom: `${heightOf(tick)}%` }}
            >
              <span data-money="">{axis(tick)}</span>
            </span>
          ))}
        </div>
        <div
          className="relative mr-2 min-w-0 flex-1 touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ height: HEIGHT }}
          role="group"
          aria-label="Evolución del patrimonio. Usa las flechas para recorrer las fechas."
          tabIndex={0}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onKeyDown={onKey}
        >
          {ticks.map((tick) => (
            <div
              key={tick}
              className={`pointer-events-none absolute inset-x-0 border-t ${
                tick === 0 && bottom < 0 ? 'border-muted-foreground' : 'border-border'
              }`}
              style={{ bottom: `${heightOf(tick)}%` }}
            />
          ))}
          <div
            className="pointer-events-none absolute inset-y-0 border-l border-muted-foreground/40"
            style={{ left: `${offsets[active]}%` }}
          />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <polyline
              points={points.map((p, i) => `${offsets[i]},${100 - heightOf(p.net)}`).join(' ')}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className="stroke-ff-blue"
            />
          </svg>
          <span
            className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-ff-blue ring-2 ring-card"
            style={{ left: `${offsets[active]}%`, bottom: `${heightOf(point.net)}%` }}
          />
        </div>
      </div>

      <div className="ml-12 mr-2 mt-2 flex justify-between text-[11px] text-muted-foreground" aria-hidden="true">
        <span>{day(points[0]!.date, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
        <span>{day(points[points.length - 1]!.date, { day: 'numeric', month: 'short', year: '2-digit' })}</span>
      </div>
    </div>
  );
}
