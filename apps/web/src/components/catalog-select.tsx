'use client';

import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Button, Input, Label } from '@flowfinance/ui';
import { Plus } from 'lucide-react';
import { CATALOG_LABEL_MAX_LENGTH, type CatalogOption } from '@flowfinance/shared/schemas';
import { createCatalogItemQuickAction } from '@/lib/catalogs/actions';
import { CATALOG_UI, type ManagedKind } from '@/lib/catalogs/config';
import { mergeById } from '@/lib/merge-by-id';
import { ManageLink } from '@/components/manage-link';

const FIELD_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Selector de un catálogo editable (banco, tipo de ingreso) con «Agregar…» dentro del propio formulario: el usuario
 * crea el elemento sin salir de la pantalla y sin perder lo que llevaba escrito, y queda elegido. Va DENTRO del
 * <form> de la pantalla, así que el alta rápida no usa otro <form> ni campos con `name`, y Enter agrega el elemento
 * en vez de enviar el formulario.
 *
 * El valor que se envía es el id del elemento (`name`). Con `emptyLabel` se ofrece también «ninguno» (valor vacío).
 *
 * Junto a «Agregar…» va «Administrar …»: la pantalla de Configuración del catálogo en otra pestaña. Al volver, el
 * formulario se refresca y `options` trae lo nuevo; lo agregado aquí se suma sin repetirse (`mergeById`).
 */
export function CatalogSelect({
  kind,
  name,
  label,
  options,
  defaultValue,
  required = false,
  emptyLabel,
  value: controlledValue,
  onChange,
}: {
  kind: ManagedKind;
  name: string;
  label: string;
  options: CatalogOption[];
  defaultValue?: string | null;
  required?: boolean;
  /** Texto de la opción vacía, p. ej. «Sin banco». Sin esto, hay que elegir uno. */
  emptyLabel?: string;
  /**
   * Para que la pantalla elija por el usuario (p. ej. una sugerencia de MiCartera): si se da, manda sobre lo elegido a mano
   * y la pantalla lo cambia desde `onChange`. Sin esto el selector lleva su propia cuenta, a partir de `defaultValue`.
   */
  value?: string;
  /** Avisa de la opción elegida (null si se eligió «ninguno»), también cuando se acaba de crear una. */
  onChange?: (option: CatalogOption | null) => void;
}) {
  const uid = useId();
  const ui = CATALOG_UI[kind];
  const behaviors = ui.behavior;
  // Lo agregado desde este formulario; la lista que se ve es la del servidor más esto (que puede cambiar al refrescar).
  const [added, setAdded] = useState<CatalogOption[]>([]);
  const items = mergeById(options, added);
  const [ownValue, setValue] = useState(defaultValue ?? (emptyLabel ? '' : (options[0]?.id ?? '')));
  const value = controlledValue ?? ownValue;

  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [behavior, setBehavior] = useState(behaviors?.defaultValue ?? '');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    setError('');
  }

  function save() {
    if (pending) return;
    setError('');
    startTransition(async () => {
      const result = await createCatalogItemQuickAction(
        behaviors ? { kind, label: newLabel, behavior } : { kind, label: newLabel },
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAdded((prev) => mergeById(prev, [result.item]));
      choose(result.item.id, mergeById(items, [result.item]));
      setNewLabel('');
      setBehavior(behaviors?.defaultValue ?? '');
      close();
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (event.key === 'Enter') {
      event.preventDefault(); // no enviar el formulario de la pantalla
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  const noOptions = items.length === 0 && !emptyLabel;

  function choose(id: string, list: CatalogOption[] = items) {
    setValue(id);
    onChange?.(list.find((i) => i.id === id) ?? null);
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${uid}-select`}>{label}</Label>
      <select
        id={`${uid}-select`}
        name={name}
        required={required}
        value={value}
        onChange={(e) => choose(e.target.value)}
        className={FIELD_CLASS}
      >
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.label}
            {i.archived ? ' (oculto)' : ''}
          </option>
        ))}
      </select>

      {noOptions && (
        <p className="text-xs text-ff-red">
          No tienes {ui.title.toLowerCase()} disponibles. Agrega uno aquí o muestra los ocultos en{' '}
          <Link href={ui.path} className="underline">
            Configuración
          </Link>
          .
        </p>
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

          {behaviors && (
            <div className="space-y-1">
              <Label htmlFor={`${uid}-behavior`}>{behaviors.question}</Label>
              <select
                id={`${uid}-behavior`}
                value={behavior}
                onChange={(e) => setBehavior(e.target.value)}
                onKeyDown={onKeyDown}
                className={FIELD_CLASS}
              >
                {Object.entries(behaviors.labels).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{behaviors.hint}</p>
            </div>
          )}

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
    </div>
  );
}
