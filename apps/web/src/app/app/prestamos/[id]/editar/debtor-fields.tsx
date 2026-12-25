'use client';

import { useState } from 'react';
import { Input, Label } from '@flowfinance/ui';
import type { CatalogOption, ContactOption } from '@flowfinance/shared/schemas';
import { ContactSelect } from '@/components/contact-select';
import { emailChangeNotice } from '@/lib/contacts/rules';

/** Lo que el préstamo tiene guardado hoy del deudor. */
export interface StoredDebtor {
  contactId: string | null;
  name: string;
  relationship: string | null;
  email: string | null;
  remindersEnabled: boolean;
}

/**
 * Deudor de un préstamo familiar al editarlo: se puede elegir otro contacto del directorio (o dejarlo a mano). Con
 * un contacto elegido, nombre, relación y correo se muestran de solo lectura y el servidor los vuelve a leer del
 * contacto al guardar; sin contacto se editan como antes. Va DENTRO del <form> de la pantalla.
 */
export function LoanDebtorFields({
  contacts,
  relationships,
  stored,
}: {
  contacts: ContactOption[];
  relationships: CatalogOption[];
  stored: StoredDebtor;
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
        <Label htmlFor="person_name">Nombre del deudor</Label>
        <Input
          key={contact?.id ?? 'manual-name'}
          id="person_name"
          name="person_name"
          required
          readOnly={!!contact}
          defaultValue={contact?.name ?? stored.name}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="relationship">Relación</Label>
        <Input
          key={contact?.id ?? 'manual-relationship'}
          id="relationship"
          name="relationship"
          readOnly={!!contact}
          defaultValue={contact ? (contact.relationship ?? '') : (stored.relationship ?? '')}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="person_email">Correo del deudor (opcional)</Label>
        <Input
          key={contact?.id ?? 'manual-email'}
          id="person_email"
          name="person_email"
          type="email"
          placeholder="correo@ejemplo.com"
          readOnly={!!contact}
          defaultValue={contact ? (contact.email ?? '') : (stored.email ?? '')}
        />
        {contact && (
          <p className="text-xs text-muted-foreground">
            Datos del contacto. Para cambiarlos, edítalo en Configuración → Contactos.
          </p>
        )}
        {emailNotice && (
          <p role="status" className="text-xs font-medium text-ff-red">
            {emailNotice}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Si lo agregas, le llegan recordatorios automáticos por correo antes y después de la fecha
          de pago, y su estado de cuenta cada mes.
        </p>
        <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            name="reminders_enabled"
            defaultChecked={stored.remindersEnabled}
            className="h-4 w-4 rounded border-border"
          />
          Enviarle recordatorios de pago y su estado de cuenta mensual
        </label>
      </div>
    </>
  );
}
