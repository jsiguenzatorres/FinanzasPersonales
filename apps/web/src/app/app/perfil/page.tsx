import Link from 'next/link';
import { getPlanLimits } from '@flowfinance/shared/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Label, Input } from '@flowfinance/ui';
import { User, Lock } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { updatePasswordAction } from '@/lib/auth/actions';
import { SubmitButton } from '@/components/submit-button';
import { InstallCard } from '@/components/pwa/install-card';
import { AssistantMark } from '@/components/finn/assistant-mark';
import { saveAssistantLookAction } from '@/lib/assistant/actions';
import { ASSISTANT_LOOKS, lookFrom } from '@/lib/assistant/look';

export default async function ProfilePage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from('users')
    .select('display_name, email, plan, plus_until')
    .eq('id', user!.id)
    .single();

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl">Perfil</h1>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <User className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Tu cuenta</CardTitle>
          <CardDescription>
            {profile?.display_name} · {profile?.email} · Plan {getPlanLimits(profile).displayName}
          </CardDescription>
          <Link href="/app/plan" className="mt-2 w-fit text-sm text-ff-blue underline-offset-4 hover:underline">
            Ver tus cupos y los planes
          </Link>
        </CardHeader>
      </Card>

      <Card id="icono" className="animate-fade-in-up scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-base">Tu MiCartera</CardTitle>
          <CardDescription>Dinos si eres mujer u hombre y el icono de tu asistente cambia. Es opcional.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={saveAssistantLookAction} className="space-y-4">
            <fieldset className="grid grid-cols-3 gap-2">
              <legend className="sr-only">Cómo quieres ver a MiCartera</legend>
              {ASSISTANT_LOOKS.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-border p-3 text-center text-sm has-[:checked]:border-ff-blue has-[:checked]:bg-ff-blue/10"
                >
                  <AssistantMark size={64} look={option.value} />
                  <input
                    type="radio"
                    name="look"
                    value={option.value}
                    defaultChecked={lookFrom(user!.user_metadata?.gender) === option.value}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <SubmitButton>Guardar</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <InstallCard />

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-yellow/10">
            <Lock className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Cambiar contraseña</CardTitle>
          <CardDescription>Elige una nueva contraseña para tu cuenta</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updatePasswordAction} className="space-y-4">
            <input type="hidden" name="redirect_to" value="/app/perfil" />
            <div className="space-y-1.5">
              <Label htmlFor="password">Nueva contraseña</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirma la contraseña</Label>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Repite la contraseña"
              />
            </div>
            <SubmitButton>Guardar contraseña</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
