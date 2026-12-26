'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { needsSecondStep } from '@/lib/auth/second-step';
import { CAPTCHA_FAILED, captchaToken, isCaptchaError } from '@/lib/captcha/config';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { DELETE_WORD } from './confirm';
import { deleteUserFiles } from './files';

const PAGE = '/app/configuracion/eliminar-cuenta';

function fail(message: string): never {
  redirect(`${PAGE}?error=${encodeURIComponent(message)}`);
}

/** La contraseña se comprueba con un cliente aparte para no cambiar la sesión abierta. */
async function checkPassword(email: string, password: string, token: string | undefined) {
  const checker = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await checker.auth.signInWithPassword({
    email,
    password,
    ...(token && { options: { captchaToken: token } }),
  });
  return error;
}

/** Elimina la cuenta de quien tiene la sesión abierta: archivos, datos y acceso. No se puede deshacer. */
export async function deleteAccountAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect('/login');

  // Una acción se puede llamar desde cualquier dirección, también las que el middleware deja abiertas.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (needsSecondStep(user, session?.access_token)) redirect(`/verificar?next=${encodeURIComponent(PAGE)}`);

  if (String(formData.get('confirm') ?? '').trim().toUpperCase() !== DELETE_WORD) {
    fail(`Escribe ${DELETE_WORD} para confirmar.`);
  }
  const wrong = await checkPassword(user.email, String(formData.get('password') ?? ''), captchaToken(formData));
  if (wrong) {
    fail(isCaptchaError(wrong.message) ? CAPTCHA_FAILED : 'La contraseña no es correcta.');
  }

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin
    .from('users')
    .select('is_superadmin')
    .eq('id', user.id)
    .single();
  if (profileError) fail('No se pudo eliminar la cuenta. Inténtalo de nuevo.');
  if (profile.is_superadmin) fail('Una cuenta de administrador no se elimina desde la app.');

  try {
    await deleteUserFiles(admin, user.id);
    const { error } = await admin.rpc('delete_account', { p_user_id: user.id });
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error('[cuenta] no se pudo eliminar:', error instanceof Error ? error.message : error);
    fail('No se pudo eliminar por completo. Inténtalo de nuevo en unos minutos.');
  }

  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login?message=' + encodeURIComponent('Tu cuenta y tus datos se eliminaron.'));
}
