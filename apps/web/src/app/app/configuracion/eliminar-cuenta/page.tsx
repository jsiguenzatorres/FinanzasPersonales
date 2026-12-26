import Link from 'next/link';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { CaptchaField } from '@/components/captcha/captcha-field';
import { SubmitButton } from '@/components/submit-button';
import { DELETE_WORD } from '@/lib/account/confirm';
import { deleteAccountAction } from '@/lib/account/delete';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function DeleteAccountPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: spaces } = await supabase.from('collab_spaces').select('name').eq('owner_id', user!.id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion/mis-datos" className="text-sm text-muted-foreground hover:underline">
          ← Mis datos
        </Link>
        <h1 className="mt-2 font-display text-2xl">Eliminar mi cuenta</h1>
        <p className="mt-1 text-sm text-muted-foreground">Es inmediato y no se puede deshacer.</p>
      </div>

      <Card>
        <CardContent className="space-y-4 py-5">
          <div>
            <h2 className="font-display text-lg">Qué se borra</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Tus movimientos, cuentas, tarjetas, deudas, préstamos, metas y viajes.</li>
              <li>Tus recibos y archivos adjuntos.</li>
              <li>Tus conversaciones con MiCartera y tu acceso a la app.</li>
              {spaces && spaces.length > 0 && (
                <li className="text-ff-red">
                  {spaces.length === 1 ? 'El espacio compartido ' : 'Los espacios compartidos '}
                  {spaces.map((s) => `«${s.name}»`).join(', ')}, también para sus otros miembros.
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2 className="font-display text-lg">Qué queda</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Si otra persona te registró un préstamo, ese registro es suyo y lo conserva.</li>
              <li>Las copias de respaldo del servicio, hasta que se renueven.</li>
            </ul>
          </div>
          <Button asChild variant="outline">
            <a href="/app/configuracion/mis-datos/descargar" download>
              Descargar mis datos antes
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <form action={deleteAccountAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="password">Tu contraseña</Label>
              <Input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Escribe {DELETE_WORD} para confirmar</Label>
              <Input id="confirm" name="confirm" autoComplete="off" autoCapitalize="characters" required />
            </div>
            <CaptchaField />
            <SubmitButton variant="destructive">Eliminar mi cuenta para siempre</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
