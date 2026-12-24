'use client';

import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import { Button, Input, Label } from '@flowfinance/ui';
import { Plus } from 'lucide-react';
import { CATALOG_LABEL_MAX_LENGTH, type CatalogOption } from '@flowfinance/shared/schemas';
import { createCatalogItemQuickAction } from '@/lib/catalogs/actions';
import { CATALOG_UI, type ManagedKind } from '@/lib/catalogs/config';
import { mergeById } from '@/lib/merge-by-id';
import { ManageLink } from '@/components/manage-link';

/**
 * Lista de casillas de un catálogo editable (preferencias de viaje) para elegir VARIOS elementos, con «Agregar…»
 * dentro del propio formulario y «Administrar …» hacia Configuración, igual que `CatalogSelect` pero de selección
 * múltiple. Va DENTRO del <form> de la pantalla: cada casilla marcada envía el id del elemento con el nombre `name`.
 * Lo que se agrega aquí queda marcado; Enter agrega el elemento en vez de enviar el formulario.
 *
 * Solo sirve para catálogos sin comportamiento (el alta rápida no pide a qué valor interno se parece).
 */
export function CatalogChecklist({
  kind,
  name,
  label,
  options,
  defaultSelected = [],
}: {
  kind: ManagedKind;
  name: string;
  label: string;
  options: CatalogOption[];
  /** Ids marcados al inicio. */
  defaultSelected?: string[];
}) {
  const uid = useId();
  const ui = CATALOG_UI[kind];
  // Lo agregado desde este formulario; la lista que se ve es la del servidor más esto (que puede cambiar al refrescar).
  const [added, setAdded] = useState<CatalogOption[]>([]);
  const items = mergeById(options, added);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(defaultSelected));

  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function close() {
    setOpen(false);
    setError('');
  }

  function save() {
    if (pending) return;
    setError('');
    startTransition(async () => {
      const result = await createCatalogItemQuickAction({ kind, label: newLabel });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAdded((prev) => mergeById(prev, [result.item]));
      toggle(result.item.id, true);
      setNewLabel('');
      close();
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault(); // no enviar el formulario de la pantalla
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>

      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Aún no tienes {ui.title.toLowerCase()}. Agrega una aquí.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {items.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={name}
                value={item.id}
                checked={selected.has(item.id)}
                onChange={(e) => toggle(item.id, e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              {item.label}
            </label>
          ))}
        </div>
      )}

      {!open ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 text-sm text-ff-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Agregar {ui.singular}
          </button>
          <ManageLink href={ui.path} label={`Administrar ${ui.title.toLowerCase()}`} />
        </div>
      ) : (
        <div
          role="group"
          aria-label={`Agregar ${ui.singular}`}
          className="space-y-3 rounded-lg border border-border bg-muted/40 p-3"
        >
          <div className="space-y-1">
            <Label htmlFor={`${uid}-new`}>{ui.nameLabel}</Label>
            <Input
              id={`${uid}-new`}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={onKeyDown}
              maxLength={CATALOG_LABEL_MAX_LENGTH}
              autoComplete="off"
              autoFocus
              placeholder={ui.placeholder}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-ff-red">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={save}
              disabled={pending || newLabel.trim() === ''}
            >
              {pending ? 'Guardando…' : `Guardar ${ui.singular}`}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={close} disabled={pending}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </fieldset>
  );
}
