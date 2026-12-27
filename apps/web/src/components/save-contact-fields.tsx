'use client';

import { useId, useState } from 'react';
import { Label } from '@flowfinance/ui';
import {
  CONTACT_ENTITY_LABELS,
  type CatalogOption,
  type ContactOption,
} from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { contactLabel, similarContacts, type ContactRole } from '@/lib/contacts/rules';

/**
 * Al escribir a mano a una persona que no está en los contactos: ofrece guardarla junto con el registro (casilla ya
 * marcada) o, si se parece a un contacto que ya existe, usar ese para no repetirla (y la casilla queda sin marcar).
 * Va DENTRO del <form>: envía `save_contact` y lo guarda `saveNewContact` en el servidor.
 */
export function SaveContactFields({
  role,
  contacts,
  name,
  email = '',
  relationships,
  onUse,
}: {
  role: ContactRole;
  contacts: ContactOption[];
  /** Lo que se lleva escrito en el formulario. */
  name: string;
  email?: string;
  /** Para pedir el parentesco aquí, si el formulario no tiene ya ese campo. */
  relationships?: CatalogOption[];
  /** El usuario dijo que es uno de sus contactos. */
  onUse: (contact: ContactOption) => void;
}) {
  const uid = useId();
  const [choice, setChoice] = useState<boolean | null>(null);
  const person = name.trim();
  if (!person) return null;

  const similar = similarContacts(contacts, person, email);
  const sameEmail =
    !!email.trim() && similar.some((c) => c.email?.toLowerCase() === email.trim().toLowerCase());
  const checked = choice ?? similar.length === 0;

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">
      {similar.length > 0 && (
        <div className="space-y-2" role="status">
          <p>
            {sameEmail ? 'Ese correo ya está en tus contactos:' : '¿Es alguien de tus contactos?'}
          </p>
          <div className="flex flex-wrap gap-2">
            {similar.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onUse(c)}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Usar a {contactLabel(c)}
              </button>
            ))}
          </div>
        </div>
      )}
      {!sameEmail && (
        <>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="save_contact"
              checked={checked}
              onChange={(e) => setChoice(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-border"
            />
            <span className="min-w-0 break-words">
              {similar.length > 0 ? 'No, es otra persona: guardar' : 'Guardar'} a {person} en mis
              contactos
            </span>
          </label>
          {checked && role === 'creditor' && (
            <div className="space-y-1">
              <Label htmlFor={`${uid}-entity`}>Es</Label>
              <select
                id={`${uid}-entity`}
                name="contact_entity_type"
                defaultValue="institution"
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {Object.entries(CONTACT_ENTITY_LABELS).map(([entity, label]) => (
                  <option key={entity} value={entity}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {checked && relationships && (
            <CatalogSelect
              kind="relationship"
              name="contact_relationship_id"
              label="Parentesco (opcional)"
              options={relationships}
              emptyLabel="Sin indicar"
            />
          )}
        </>
      )}
    </div>
  );
}

/** Los recordatorios van por correo: sin él no llegan, y conviene saberlo antes de guardar. */
export function NoEmailNotice({
  contact,
  name,
  email,
}: {
  contact: ContactOption | null;
  name: string;
  email: string;
}) {
  if (contact ? contact.email : !name.trim() || email.trim()) return null;
  return (
    <p role="status" className="text-xs text-ff-yellow">
      Sin correo no le llegarán recordatorios.
      {contact && ' Puedes agregarlo en Configuración → Contactos.'}
    </p>
  );
}
