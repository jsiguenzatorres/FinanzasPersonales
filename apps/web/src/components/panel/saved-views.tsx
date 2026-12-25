'use client';

import { useId, useState, useTransition } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Label, cn } from '@flowfinance/ui';
import { parseState, serializeState, type PanelState } from '@/lib/dashboard/panel/state';
import { deleteViewAction, saveViewAction, type ViewsResult } from '@/lib/saved-views/actions';
import type { SavedView, ViewScreen } from '@/lib/saved-views/load';
import { Sheet } from './sheet';

/** Las vistas que el usuario guardó: un toque las abre. Un período en curso («este mes») sigue siendo el actual. */
export function SavedViews({
  screen,
  initialViews,
  state,
  base,
  today,
  onApply,
}: {
  screen: ViewScreen;
  initialViews: SavedView[];
  state: PanelState;
  /** Con qué se abre la pantalla: se guarda solo lo que cambia. */
  base: PanelState;
  today: string;
  onApply: (state: PanelState) => void;
}) {
  const uid = useId();
  const [views, setViews] = useState(initialViews);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const query = serializeState(state, today, base).toString();
  const active = views.find((view) => view.query === query);

  const run = (action: () => Promise<ViewsResult>, done: string, after?: () => void) =>
    startTransition(async () => {
      const result = await action().catch(() => ({
        error: 'No se pudo guardar. Revisa tu conexión.',
      }));
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setError('');
      setViews(result.views);
      toast.success(done);
      after?.();
    });

  const close = () => {
    setOpen(false);
    setError('');
  };

  return (
    <>
      <div
        role="group"
        aria-label="Vistas guardadas"
        className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {views.map((view) => (
          <button
            key={view.id}
            type="button"
            aria-pressed={view === active}
            onClick={() => onApply(parseState(new URLSearchParams(view.query), today, base))}
            className={cn(
              'h-10 max-w-60 shrink-0 truncate rounded-full border px-4 text-sm font-medium transition-colors duration-150',
              view === active
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {view.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setName(active?.name ?? '');
            setOpen(true);
          }}
          className="flex h-10 shrink-0 items-center gap-2 rounded-full border border-dashed border-border px-4 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          {views.length > 0 ? 'Mis vistas' : 'Guardar esta vista'}
        </button>
      </div>

      <Sheet open={open} onClose={close} title="Mis vistas">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => saveViewAction(screen, name, query), 'Vista guardada', close);
          }}
        >
          <Label htmlFor={`${uid}-name`}>Guardar lo que estás viendo</Label>
          <div className="flex gap-2">
            <Input
              id={`${uid}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ej. Supermercado con tarjeta"
              maxLength={40}
              required
              aria-describedby={`${uid}-help`}
              className="h-11"
            />
            <Button type="submit" disabled={pending} className="h-11">
              Guardar
            </Button>
          </div>
          <p id={`${uid}-help`} className="text-xs text-muted-foreground">
            Guarda el período, la agrupación y los filtros. Con un nombre que ya usaste, lo
            reemplaza.
          </p>
          {error && (
            <p role="alert" className="text-sm font-medium text-ff-red">
              {error}
            </p>
          )}
        </form>
        {views.length > 0 && (
          <ul className="mt-5 divide-y divide-border border-t border-border">
            {views.map((view) => (
              <li key={view.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onApply(parseState(new URLSearchParams(view.query), today, base));
                    close();
                  }}
                  className="min-h-12 min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline"
                >
                  {view.name}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => deleteViewAction(screen, view.id), 'Vista borrada')}
                  aria-label={`Borrar la vista ${view.name}`}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-ff-red"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}
