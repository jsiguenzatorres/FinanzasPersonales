import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { AlertTriangle, ChevronLeft } from 'lucide-react';
import { ContactForm } from '@/components/contact-form';
import { SubmitButton } from '@/components/submit-button';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { syncContactEmailAction, updateContactAction } from '@/lib/contacts/actions';
import { getContact } from '@/lib/contacts/queries';
import { emailDiffers } from '@/lib/contacts/rules';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const contact = await getContact(supabase, id);
  if (!contact) notFound();

  const [relationships, { data: loans }, { data: portfolio }] = await Promise.all([
    fetchCatalogOptions(supabase, 'relationship', contact.relationship_id),
    supabase.from('family_loans').select('id, person_name, person_email').eq('contact_id', id),
    supabase
      .from('loan_portfolio')
      .select('id, borrower_name, borrower_email')
      .eq('contact_id', id),
  ]);

  // Préstamos vinculados que quedaron con otro correo: el contacto no se los copia solo (es la llave del portal).
  const stale = [
    ...(loans ?? [])
      .filter((l) => emailDiffers(contact.email, l.person_email))
      .map((l) => ({
        key: `f-${l.id}`,
        name: l.person_name,
        email: l.person_email,
        kind: 'Préstamo familiar',
      })),
    ...(portfolio ?? [])
      .filter((l) => emailDiffers(contact.email, l.borrower_email))
      .map((l) => ({
        key: `p-${l.id}`,
        name: l.borrower_name,
        email: l.borrower_email,
        kind: 'Préstamo con interés',
      })),
  ];
  const linked = (loans?.length ?? 0) + (portfolio?.length ?? 0);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/app/configuracion/contactos"
          className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Contactos
        </Link>
        <h1 className="font-display text-2xl">{contact.full_name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {linked > 0
            ? `Vinculado a ${linked} préstamo${linked === 1 ? '' : 's'}.`
            : 'Aún no está vinculado a ningún préstamo.'}{' '}
          Cambiar sus datos no modifica los préstamos que ya existen; se actualizan al editarlos y
          guardarlos.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle>Datos del contacto</CardTitle>
          <CardDescription>
            Los préstamos nuevos que elijan a este contacto tomarán estos datos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContactForm
            action={updateContactAction}
            contact={contact}
            relationships={relationships}
            submitLabel="Guardar cambios"
          />
        </CardContent>
      </Card>

      {stale.length > 0 && (
        <Card className="animate-fade-in-up border-ff-yellow/50" style={{ animationDelay: '60ms' }}>
          <CardHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-yellow/10">
              <AlertTriangle className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
            </div>
            <CardTitle className="text-base">
              {stale.length} préstamo{stale.length === 1 ? '' : 's'} con otro correo
            </CardTitle>
            <CardDescription>
              El correo de un préstamo es con el que el deudor entra a su portal y recibe los
              recordatorios. Estos préstamos siguen con el correo que tenían, distinto del actual
              del contacto.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="divide-y divide-border text-sm">
              {stale.map((s) => (
                <li key={s.key} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    {s.name} <span className="text-muted-foreground">· {s.kind}</span>
                  </span>
                  <span className="text-muted-foreground">{s.email ?? 'Sin correo'}</span>
                </li>
              ))}
            </ul>
            {contact.email ? (
              <form action={syncContactEmailAction} className="space-y-3">
                <input type="hidden" name="id" value={contact.id} />
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="confirm"
                    required
                    className="mt-0.5 h-4 w-4 rounded border-border"
                  />
                  <span>
                    Entiendo que, con el correo nuevo ({contact.email}), el anterior deja de ver
                    estos préstamos en su portal.
                  </span>
                </label>
                <SubmitButton variant="outline">
                  Usar el correo del contacto en estos préstamos
                </SubmitButton>
              </form>
            ) : (
              <p className="text-sm text-muted-foreground">
                El contacto no tiene correo; agrégalo arriba si quieres copiarlo a estos préstamos.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
