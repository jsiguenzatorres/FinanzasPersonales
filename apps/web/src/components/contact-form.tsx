import { Input, Label } from '@flowfinance/ui';
import {
  CONTACT_ENTITY_LABELS,
  CONTACT_KIND_LABELS,
  CONTACT_NAME_MAX_LENGTH,
  type CatalogOption,
} from '@flowfinance/shared/schemas';
import Link from 'next/link';
import { SubmitButton } from '@/components/submit-button';
import type { ContactRow } from '@/lib/contacts/queries';

const FIELD_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Formulario de un contacto (alta y edición en Configuración → Contactos). Es el mismo para los dos: con `contact`
 * edita ese contacto, sin él agrega uno nuevo. No pide documento de identidad (dato sensible que no hace falta).
 */
export function ContactForm({
  action,
  contact,
  relationships,
  submitLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  contact?: ContactRow;
  relationships: CatalogOption[];
  submitLabel: string;
}) {
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {contact && <input type="hidden" name="id" value={contact.id} />}

      <div className="space-y-1">
        <Label htmlFor="contact-entity">Es</Label>
        <select
          id="contact-entity"
          name="entity_type"
          defaultValue={contact?.entity_type ?? 'person'}
          className={FIELD_CLASS}
        >
          {Object.entries(CONTACT_ENTITY_LABELS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="contact-kind">¿Qué relación de dinero tienen?</Label>
        <select
          id="contact-kind"
          name="kind"
          defaultValue={contact?.kind ?? 'debtor'}
          className={FIELD_CLASS}
        >
          {Object.entries(CONTACT_KIND_LABELS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="contact-name">Nombre completo o razón social</Label>
        <Input
          id="contact-name"
          name="full_name"
          required
          maxLength={CONTACT_NAME_MAX_LENGTH}
          autoComplete="off"
          defaultValue={contact?.full_name}
          placeholder="Nombre Apellido"
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="contact-alias">Alias (opcional)</Label>
        <Input
          id="contact-alias"
          name="alias"
          maxLength={60}
          autoComplete="off"
          defaultValue={contact?.alias ?? ''}
          placeholder="Para encontrarlo rápido"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="contact-relationship">Parentesco</Label>
        <select
          id="contact-relationship"
          name="relationship_id"
          defaultValue={contact?.relationship_id ?? ''}
          className={FIELD_CLASS}
        >
          <option value="">Sin parentesco</option>
          {relationships.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
              {r.archived ? ' (oculto)' : ''}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          Obligatorio para una persona que te debe; puede quedar vacío en una institución o en
          alguien a quien le debes. ¿Falta uno? Agrégalo en{' '}
          <Link href="/app/configuracion/parentescos" className="underline">
            Parentescos
          </Link>
          .
        </p>
      </div>

      <div className="space-y-1">
        <Label htmlFor="contact-email">Correo (opcional)</Label>
        <Input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={contact?.email ?? ''}
          placeholder="correo@ejemplo.com"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="contact-phone">Celular (opcional)</Label>
        <Input
          id="contact-phone"
          name="phone"
          type="tel"
          maxLength={30}
          autoComplete="off"
          defaultValue={contact?.phone ?? ''}
        />
      </div>

      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="contact-address">Dirección (opcional)</Label>
        <Input
          id="contact-address"
          name="address"
          maxLength={200}
          autoComplete="off"
          defaultValue={contact?.address ?? ''}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="contact-notes">Notas (opcional)</Label>
        <textarea
          id="contact-notes"
          name="notes"
          rows={2}
          maxLength={500}
          defaultValue={contact?.notes ?? ''}
          className="flex w-full rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          name="is_favorite"
          defaultChecked={contact?.is_favorite ?? false}
          className="h-4 w-4 rounded border-border"
        />
        Favorito (aparece primero al elegirlo)
      </label>

      <div className="sm:col-span-2">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
