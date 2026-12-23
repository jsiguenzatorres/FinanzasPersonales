import Link from 'next/link';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@flowfinance/ui';
import { ChevronLeft, Eye, EyeOff, Pencil, Plus, Search, Star, Users } from 'lucide-react';
import { CONTACT_ENTITY_LABELS, CONTACT_KIND_LABELS } from '@flowfinance/shared/schemas';
import { ContactForm } from '@/components/contact-form';
import { SubmitButton } from '@/components/submit-button';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import {
  createContactAction,
  createContactsFromExistingAction,
  setContactArchivedAction,
  setContactFavoriteAction,
} from '@/lib/contacts/actions';
import { listContacts, type ContactRow } from '@/lib/contacts/queries';
import { matchesQuery, sortContacts } from '@/lib/contacts/rules';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function Line({ contact, q }: { contact: ContactRow; q: string }) {
  const hidden = contact.archived_at !== null;
  const detail = [
    CONTACT_KIND_LABELS[contact.kind],
    CONTACT_ENTITY_LABELS[contact.entity_type],
    contact.relationship,
  ]
    .filter(Boolean)
    .join(' · ');
  const reach = [contact.email, contact.phone].filter(Boolean).join(' · ');

  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm ${hidden ? 'text-muted-foreground line-through' : ''}`}>
            {contact.full_name}
            {contact.alias ? (
              <span className="text-muted-foreground"> ({contact.alias})</span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {detail}
            {hidden ? ' · Oculto' : ''}
          </p>
          {reach && <p className="truncate text-xs text-muted-foreground">{reach}</p>}
        </div>
        <div className="flex items-center gap-1">
          <form action={setContactFavoriteAction}>
            <input type="hidden" name="id" value={contact.id} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="favorite" value={contact.is_favorite ? 'false' : 'true'} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              aria-pressed={contact.is_favorite}
              aria-label={`${contact.is_favorite ? 'Quitar de favoritos a' : 'Marcar como favorito a'} ${contact.full_name}`}
              className="h-8 px-2 text-muted-foreground"
            >
              <Star
                className={`h-4 w-4 ${contact.is_favorite ? 'fill-ff-yellow text-ff-yellow' : ''}`}
                aria-hidden="true"
              />
            </Button>
          </form>
          <Link
            href={`/app/configuracion/contactos/${contact.id}`}
            aria-label={`Editar ${contact.full_name}`}
            className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Editar
          </Link>
          <form action={setContactArchivedAction}>
            <input type="hidden" name="id" value={contact.id} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="archived" value={hidden ? 'false' : 'true'} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              aria-label={`${hidden ? 'Mostrar' : 'Ocultar'} ${contact.full_name}`}
              className="h-8 gap-1.5 px-2 text-muted-foreground"
            >
              {hidden ? (
                <Eye className="h-4 w-4" aria-hidden="true" />
              ) : (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              )}
              {hidden ? 'Mostrar' : 'Ocultar'}
            </Button>
          </form>
        </div>
      </div>
    </li>
  );
}

/**
 * Configuración → Contactos: el directorio de deudores y acreedores que se repiten. Se agregan una vez y se eligen
 * en los formularios de préstamos, cartera y deudas. Un contacto no se borra: se oculta y deja de ofrecerse, pero lo
 * ya registrado conserva sus datos.
 */
export default async function ContactsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = '' } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const [rows, relationships] = await Promise.all([
    listContacts(supabase),
    fetchCatalogOptions(supabase, 'relationship'),
  ]);

  const found = sortContacts(rows.filter((c) => matchesQuery(c, q)));
  const active = found.filter((c) => !c.archived_at);
  const hidden = found.filter((c) => c.archived_at);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/configuracion"
          className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Configuración
        </Link>
        <h1 className="font-display text-2xl">Contactos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Las personas e instituciones que se repiten como deudor o acreedor. Regístralas una vez y
          elígelas al crear un préstamo, un préstamo con interés o una deuda. Ocultar un contacto no
          borra nada: lo ya registrado conserva sus datos.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Plus className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>Agregar contacto</CardTitle>
          <CardDescription>
            No se pide documento de identidad: no hace falta para cobrar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContactForm
            action={createContactAction}
            relationships={relationships}
            submitLabel="Agregar contacto"
          />
        </CardContent>
      </Card>

      <Card className="animate-fade-in-up" style={{ animationDelay: '40ms' }}>
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Users className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Crear contactos desde lo que ya registraste</CardTitle>
          <CardDescription>
            Toma los deudores de tus préstamos familiares y de tu cartera, y los acreedores de tus
            deudas, y los deja como contactos sin duplicar (por correo o por nombre). No cambia tus
            préstamos ni tus deudas: solo los vincula.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createContactsFromExistingAction}>
            <SubmitButton variant="outline">
              Crear contactos desde mis préstamos y deudas
            </SubmitButton>
          </form>
        </CardContent>
      </Card>

      <form method="get" className="flex items-center gap-2" role="search">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Buscar por nombre, alias, correo o celular"
            aria-label="Buscar contactos"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
        {q && (
          <Link
            href="/app/configuracion/contactos"
            className="text-sm text-muted-foreground underline"
          >
            Limpiar
          </Link>
        )}
      </form>

      <Card className="animate-fade-in-up" style={{ animationDelay: '80ms' }}>
        <CardContent className="py-2">
          {active.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {q
                ? 'Ningún contacto coincide con la búsqueda.'
                : 'Aún no tienes contactos. Agrega uno arriba o créalos desde lo que ya registraste.'}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {active.map((c) => (
                <Line key={c.id} contact={c} q={q} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {hidden.length > 0 && (
        <Card className="animate-fade-in-up" style={{ animationDelay: '120ms' }}>
          <CardHeader>
            <CardTitle className="text-base">Ocultos ({hidden.length})</CardTitle>
            <CardDescription>
              No se ofrecen en los formularios, pero lo ya registrado los conserva.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <ul className="divide-y divide-border">
              {hidden.map((c) => (
                <Line key={c.id} contact={c} q={q} />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
