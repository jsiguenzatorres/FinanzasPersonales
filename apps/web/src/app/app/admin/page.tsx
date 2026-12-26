import { getPlanLimits, hasPlus } from '@flowfinance/shared/config';
import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { ShieldCheck } from 'lucide-react';
import { requireSuperadmin } from '@/lib/admin/guard';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export default async function AdminUsersPage() {
  await requireSuperadmin();

  const admin = createSupabaseAdminClient();
  const { data: users } = await admin
    .from('users')
    .select('id, display_name, email, plan, plus_until, is_superadmin, created_at')
    .order('created_at', { ascending: false });

  const { data: feedback } = await admin
    .from('plan_feedback')
    .select('user_id, would_pay, missed_feature')
    .order('updated_at', { ascending: false });
  const answers = feedback ?? [];
  const total = (value: string) => answers.filter((f) => f.would_pay === value).length;
  const comments = answers.filter((f) => f.missed_feature);

  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('es-SV', { dateStyle: 'medium' });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl">Administración de usuarios</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/app/admin/pagos">Cobros</Link>
          </Button>
          <Button asChild>
            <Link href="/app/admin/nuevo">+ Crear usuario</Link>
          </Button>
        </div>
      </div>

      {answers.length > 0 && (
        <Card>
          <CardContent className="space-y-3 py-4 text-sm">
            <p className="font-medium">
              ¿Pagarían Plus? Sí {total('yes')} · Tal vez {total('maybe')} · No {total('no')}
            </p>
            {comments.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {comments.map((f) => (
                  <li key={f.user_id} className="break-words">
                    {f.missed_feature}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {(users ?? []).length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">No hay usuarios registrados.</p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {(users ?? []).map((u, i) => (
            <div key={u.id} className={`px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}>
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ff-blue/10 text-sm">
                  {u.display_name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-medium">
                    {u.display_name}
                    {u.is_superadmin && (
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ff-yellow" aria-label="Superadmin" />
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm">{getPlanLimits(u).displayName}</p>
                  {u.plan === 'free' && u.plus_until && hasPlus(u) && (
                    <p className="text-xs text-muted-foreground">hasta {fmtDate(u.plus_until)}</p>
                  )}
                  <p className="text-xs text-muted-foreground">{fmtDate(u.created_at)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="py-4 text-xs text-muted-foreground">
          Las cuentas creadas aquí quedan con el correo confirmado automáticamente — no reciben el
          correo de bienvenida de registro público.
        </CardContent>
      </Card>
    </div>
  );
}

