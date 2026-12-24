'use client';

import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import { Button, Input, Label } from '@flowfinance/ui';
import { Plus } from 'lucide-react';
import { CATEGORY_NAME_MAX_LENGTH } from '@flowfinance/shared/schemas';
import { createCategoryQuickAction } from '@/lib/categories/actions';
import { ManageLink } from '@/components/manage-link';
import { MONEY_CLASSES } from '@/lib/categories/money-classes';
import type { CategoryRef, GroupRef } from '@/lib/categories/quick-types';

const NEW_GROUP = '__new__';

const FIELD_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * «Agregar categoría» dentro de un formulario de gasto, suscripción o presupuesto: el usuario crea la categoría sin
 * salir de la pantalla y sin perder lo que llevaba escrito. Va DENTRO del <form> de la pantalla, así que no usa otro
 * <form> ni campos con `name` (no se envían con el formulario) y Enter agrega la categoría en vez de enviar el formulario.
 *
 * - `subcategory`: elige el grupo donde va, o «Grupo nuevo» (crea el grupo y la categoría con el mismo nombre).
 * - `group`: el presupuesto reparte por grupo, así que siempre crea un grupo nuevo (con su primera categoría adentro).
 *
 * Junto al botón va «Administrar categorías»: la pantalla de Configuración (renombrar, ocultar) en otra pestaña.
 */
export function CategoryQuickAdd({
  mode,
  groups = [],
  triggerLabel = 'Agregar categoría',
  onCreated,
}: {
  mode: 'subcategory' | 'group';
  groups?: GroupRef[];
  triggerLabel?: string;
  onCreated: (created: { category: CategoryRef; group: GroupRef }) => void;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState(mode === 'group' ? NEW_GROUP : '');
  const [moneyClass, setMoneyClass] = useState<string>('need');
  const [icon, setIcon] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const createsGroup = mode === 'group' || groupId === NEW_GROUP;

  function close() {
    setOpen(false);
    setError('');
  }

  function save() {
    if (pending) return;
    if (mode === 'subcategory' && !groupId) {
      setError('Elige el grupo donde va la categoría.');
      return;
    }
    setError('');
    startTransition(async () => {
      const result = await createCategoryQuickAction({
        name,
        money_class: moneyClass,
        ...(createsGroup
          ? { icon: icon.trim() || undefined, with_first_subcategory: true }
          : { parent_id: groupId }),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onCreated({ category: result.category, group: result.group });
      setName('');
      setIcon('');
      setGroupId(mode === 'group' ? NEW_GROUP : '');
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

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 text-sm text-ff-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {triggerLabel}
        </button>
        <ManageLink href="/app/configuracion/categorias" label="Administrar categorías" />
      </div>
    );
  }

  return (
    <div role="group" aria-label="Agregar categoría" className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
      <div className="space-y-1">
        <Label htmlFor={`${uid}-name`}>Nombre de la categoría</Label>
        <Input
          id={`${uid}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={CATEGORY_NAME_MAX_LENGTH}
          autoComplete="off"
          autoFocus
          placeholder={mode === 'group' ? 'Mascotas' : 'Gas propano'}
        />
      </div>

      {mode === 'subcategory' && (
        <div className="space-y-1">
          <Label htmlFor={`${uid}-group`}>Dentro del grupo</Label>
          <select
            id={`${uid}-group`}
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            onKeyDown={onKeyDown}
            className={FIELD_CLASS}
          >
            <option value="" disabled>
              Elige un grupo
            </option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.icon ? `${g.icon} ` : ''}
                {g.name}
              </option>
            ))}
            <option value={NEW_GROUP}>— Grupo nuevo —</option>
          </select>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${uid}-class`}>Tipo de gasto</Label>
          <select
            id={`${uid}-class`}
            value={moneyClass}
            onChange={(e) => setMoneyClass(e.target.value)}
            onKeyDown={onKeyDown}
            className={FIELD_CLASS}
          >
            {MONEY_CLASSES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        {createsGroup && (
          <div className="space-y-1">
            <Label htmlFor={`${uid}-icon`}>Ícono (opcional)</Label>
            <Input
              id={`${uid}-icon`}
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              onKeyDown={onKeyDown}
              maxLength={16}
              autoComplete="off"
              placeholder="🐶"
              className="max-w-24"
            />
          </div>
        )}
      </div>

      {createsGroup && (
        <p className="text-xs text-muted-foreground">
          Se crea un grupo nuevo con una categoría del mismo nombre adentro, lista para usar.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-ff-red">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <Button type="button" size="sm" onClick={save} disabled={pending || name.trim() === ''}>
          {pending ? 'Guardando…' : 'Guardar categoría'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={close} disabled={pending}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
