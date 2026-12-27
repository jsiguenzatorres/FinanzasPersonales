'use client';

import { useId, useState, useTransition, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Button, Input, Label } from '@flowfinance/ui';
import { Plus } from 'lucide-react';
import {
  CONTACT_ENTITY_LABELS,
  CONTACT_NAME_MAX_LENGTH,
  contactNeedsRelationship,
  type CatalogOption,
  type ContactEntityType,
  type ContactOption,
} from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { createContactQuickAction } from '@/lib/contacts/actions';
import { contactLabel, type ContactRole } from '@/lib/contacts/rules';
import { mergeById } from '@/lib/merge-by-id';
import { ManageLink } from '@/components/manage-link';

const FIELD_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

const ROLE_TEXT: Record<ContactRole, { label: string; noun: string; empty: string }> = {
  debtor: {
    label: 'Deudor guardado',
    noun: 'deudor',
    empty: 'Escribir los datos a mano',
  },
  creditor: {
    label: 'Acreedor guardado',
    noun: 'acreedor',
    empty: 'Escribir el acreedor a mano',
  },
};

/**
 * Selector del directorio de contactos con «Agregar contacto…» dentro del propio formulario: el usuario guarda a la
 * persona sin salir de la pantalla y sin perder lo que llevaba escrito, y queda elegida. Va DENTRO del <form> de la
 * pantalla, así que el alta rápida no usa otro <form> ni campos con `name`, y Enter agrega el contacto en vez de
 * enviar el formulario.
 *
 * El valor que se envía es el id del contacto (`contact_id`); vacío significa «escribir a mano». El formulario recibe
 * el contacto elegido en `onChange` para mostrar sus datos; el servidor vuelve a leerlos del contacto al guardar.
 *
 * Junto a «Agregar contacto» va «Administrar contactos»: el directorio en otra pestaña. Al volver, el formulario se
 * refresca y `contacts` trae los cambios; lo agregado aquí se suma sin repetirse (`mergeById`).
 */
export function ContactSelect({
  role,
  contacts,
  relationships,
  defaultValue = '',
  value: controlledValue,
  onChange,
}: {
  role: ContactRole;
  contacts: ContactOption[];
  relationships: CatalogOption[];
  /** Contacto que ya está elegido al abrir el formulario (al editar un registro vinculado); vacío = a mano. */
  defaultValue?: string;
  /** Para que la pantalla elija por el usuario (al aceptar un contacto parecido): si se da, manda sobre lo elegido aquí. */
  value?: string;
  /** Avisa del contacto elegido (null si se eligió escribir a mano), también cuando se acaba de crear uno. */
  onChange: (contact: ContactOption | null) => void;
}) {
  const uid = useId();
  const text = ROLE_TEXT[role];
  // Lo agregado desde este formulario; la lista que se ve es la del servidor más esto (que puede cambiar al refrescar).
  const [added, setAdded] = useState<ContactOption[]>([]);
  const items = mergeById(contacts, added);
  const [ownValue, setValue] = useState(defaultValue);
  const value = controlledValue ?? ownValue;

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [entityType, setEntityType] = useState<ContactEntityType>(
    role === 'creditor' ? 'institution' : 'person',
  );
  // El deudor siempre es una persona con parentesco obligatorio (el primero ya está elegido en la lista); en un
  // acreedor el parentesco es opcional y empieza vacío.
  const [relationshipId, setRelationshipId] = useState(
    role === 'debtor' ? (relationships[0]?.id ?? '') : '',
  );
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  // Una persona que me debe lleva parentesco obligatorio; un acreedor o una institución, opcional.
  const needsRelationship = contactNeedsRelationship(role, entityType);

  function choose(id: string, list: ContactOption[] = items) {
    setValue(id);
    onChange(list.find((c) => c.id === id) ?? null);
  }

  function close() {
    setOpen(false);
    setError('');
  }

  function save() {
    if (pending) return;
    setError('');
    startTransition(async () => {
      const result = await createContactQuickAction({
        kind: role,
        entity_type: entityType,
        full_name: name,
        relationship_id: entityType === 'person' ? relationshipId || undefined : undefined,
        email: email || undefined,
        phone: phone || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAdded((prev) => mergeById(prev, [result.contact]));
      choose(result.contact.id, mergeById(items, [result.contact]));
      setName('');
      setEmail('');
      setPhone('');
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

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${uid}-select`}>{text.label}</Label>
      <select
        id={`${uid}-select`}
        name="contact_id"
        value={value}
        onChange={(e) => choose(e.target.value)}
        className={FIELD_CLASS}
      >
        <option value="">{text.empty}</option>
        {items.map((c) => (
          <option key={c.id} value={c.id}>
            {c.favorite ? '★ ' : ''}
            {contactLabel(c)}
            {c.relationship ? ` · ${c.relationship}` : ''}
          </option>
        ))}
      </select>

      {items.length === 0 && !open && (
        <p className="text-xs text-muted-foreground">
          Aún no tienes {text.noun}es guardados. Agrega uno aquí o créalos desde lo que ya
          registraste en{' '}
          <Link href="/app/configuracion/contactos" className="underline">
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
            Agregar contacto
          </button>
          <ManageLink href="/app/configuracion/contactos" label="Administrar contactos" />
        </div>
      ) : (
        <div
          role="group"
          aria-label="Agregar contacto"
          className="space-y-3 rounded-lg border border-border bg-muted/40 p-3"
        >
          {role === 'creditor' && (
            <div className="space-y-1">
              <Label htmlFor={`${uid}-entity`}>Es</Label>
              <select
                id={`${uid}-entity`}
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value as ContactEntityType);
                  setRelationshipId(''); // el selector de parentesco se vuelve a montar vacío
                }}
                onKeyDown={onKeyDown}
                className={FIELD_CLASS}
              >
                {Object.entries(CONTACT_ENTITY_LABELS).map(([entity, label]) => (
                  <option key={entity} value={entity}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor={`${uid}-name`}>Nombre completo o razón social</Label>
            <Input
              id={`${uid}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={onKeyDown}
              maxLength={CONTACT_NAME_MAX_LENGTH}
              autoComplete="off"
              autoFocus
              placeholder="Nombre Apellido"
            />
          </div>

          {entityType === 'person' && (
            <CatalogSelect
              kind="relationship"
              name=""
              label={needsRelationship ? 'Parentesco' : 'Parentesco (opcional)'}
              options={relationships}
              emptyLabel={needsRelationship ? undefined : 'Sin parentesco'}
              onChange={(option) => setRelationshipId(option?.id ?? '')}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${uid}-email`}>Correo (opcional)</Label>
              <Input
                id={`${uid}-email`}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={onKeyDown}
                autoComplete="off"
                placeholder="correo@ejemplo.com"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-phone`}>Celular (opcional)</Label>
              <Input
                id={`${uid}-phone`}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={onKeyDown}
                maxLength={30}
                autoComplete="off"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-ff-red">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={save} disabled={pending || name.trim() === ''}>
              {pending ? 'Guardando…' : 'Guardar contacto'}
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
