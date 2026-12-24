'use client';

import { useState } from 'react';
import { Input, Label } from '@flowfinance/ui';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';
import { ContactSelect } from '@/components/contact-select';
import { emailChangeNotice } from '@/lib/contacts/rules';

/** Lo que el préstamo con interés tiene guardado hoy del deudor. */
export interface StoredBorrower {
  contactId: string | null;
  name: string;
  phone: string | null;
  email: string | null;
}

/**
 * Deudor de un préstamo con interés al editarlo: se puede elegir otro contacto del directorio (o dejarlo a mano).
 * Con un contacto elegido, nombre, teléfono y correo se muestran de solo lectura y el servidor los vuelve a leer del
 * contacto al guardar; sin contacto se editan como antes. Va DENTRO del <form> de la pantalla.
 */
export function BorrowerFields({
  contacts,
  relationships,
  stored,
}: {
  contacts: ContactOption[];
  relationships: CatalogOption[];
  stored: StoredBorrower;
}) {
  const [contact, setContact] = useState<ContactOption | null>(
    contacts.find((c) => c.id === stored.contactId) ?? null,
  );
  // El correo es la llave del portal del deudor: si el que se va a guardar es otro, se avisa antes.
  const emailNotice = contact ? emailChangeNotice(stored.email, contact.email) : null;

  return (
    <>
      <ContactSelect
        role="debtor"
        contacts={contacts}
        relationships={relationships}
        defaultValue={stored.contactId ?? ''}
        onChange={setContact}
      />

      <div className="space-y-1.5">
        <Label htmlFor="borrower_name">Nombre del deudor</Label>
        <Input
          key={contact?.id ?? 'manual-name'}
          id="borrower_name"
          name="borrower_name"
          required
          readOnly={!!contact}
          defaultValue={contact?.name ?? stored.name}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="borrower_phone">Teléfono (opcional)</Label>
          <Input
            key={contact?.id ?? 'manual-phone'}
            id="borrower_phone"
            name="borrower_phone"
            readOnly={!!contact}
            defaultValue={contact ? (contact.phone ?? '') : (stored.phone ?? '')}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="borrower_email">Correo (opcional)</Label>
          <Input
            key={contact?.id ?? 'manual-email'}
            id="borrower_email"
            name="borrower_email"
            type="email"
            readOnly={!!contact}
            defaultValue={contact ? (contact.email ?? '') : (stored.email ?? '')}
          />
        </div>
      </div>
      {contact && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Datos del contacto. Para cambiarlos, edítalo en Configuración → Contactos.
        </p>
      )}
      {emailNotice && (
        <p role="status" className="-mt-2 text-xs font-medium text-ff-red">
          {emailNotice}
        </p>
      )}
    </>
  );
}
