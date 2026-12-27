'use server';

import { redirect } from 'next/navigation';
import { loginSchema, signupSchema, forgotPasswordSchema, updatePasswordSchema } from '@flowfinance/shared/schemas';
import { CAPTCHA_FAILED, captchaToken, isCaptchaError } from '@/lib/captcha/config';
import { recordAcceptance } from '@/lib/legal/acceptance';
import { legalInfo } from '@/lib/legal/info';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { forgetThisDevice } from '@/lib/push/device';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LEAKED_PASSWORD, isLeakedPassword } from './leaked-password';
import { needsSecondStep } from './second-step';

function translateAuthError(message: string): string {
  const known: Record<string, string> = {
    'Invalid login credentials': 'Correo o contraseña incorrectos.',
    'User already registered': 'Ya existe una cuenta con ese correo.',
    'Email not confirmed': 'Confirma tu correo antes de iniciar sesión.',
    'New password should be different from the old password.': 'Elige una contraseña distinta a la actual.',
    'Auth session missing!': 'El enlace venció o ya se usó. Solicita uno nuevo.',
  };
  if (isCaptchaError(message)) return CAPTCHA_FAILED;
  return known[message] ?? message;
}

export async function signInAction(formData: FormData) {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    redirect('/login?error=' + encodeURIComponent('Revisa tu correo y contraseña.'));
  }

  const supabase = await createSupabaseServerClient();
  const token = captchaToken(formData);
  const { data, error } = await supabase.auth.signInWithPassword(
    token ? { ...parsed.data, options: { captchaToken: token } } : parsed.data,
  );

  if (error) {
    redirect('/login?error=' + encodeURIComponent(translateAuthError(error.message)));
  }

  // Directo, sin pasar por /app: el middleware lo desviaría, pero la dirección del navegador se quedaría en /app y el
  // formulario del código se enviaría a la página equivocada.
  if (data.user && needsSecondStep(data.user, data.session?.access_token)) {
    redirect('/verificar?next=/app');
  }

  redirect('/app');
}

export async function signUpAction(formData: FormData) {
  const parsed = signupSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    displayName: formData.get('displayName'),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/signup?error=' + encodeURIComponent(message));
  }

  const legal = legalInfo();
  if (legal && formData.get('acceptLegal') !== 'on') {
    redirect('/signup?error=' + encodeURIComponent('Para crear tu cuenta, acepta los términos y la política de privacidad.'));
  }

  if (await isLeakedPassword(parsed.data.password)) {
    redirect('/signup?error=' + encodeURIComponent(LEAKED_PASSWORD));
  }

  const supabase = await createSupabaseServerClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  const token = captchaToken(formData);

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
      emailRedirectTo: `${appUrl}/auth/callback`,
      ...(token && { captchaToken: token }),
    },
  });

  if (error) {
    redirect('/signup?error=' + encodeURIComponent(translateAuthError(error.message)));
  }

  // Todavía sin sesión (falta confirmar el correo): se anota con la llave de servidor. Si falla, o si el correo ya
  // tenía cuenta, la app pide la aceptación al entrar.
  if (legal && data.user) {
    await recordAcceptance(createSupabaseAdminClient(), data.user.id, formData.get('aiConsent') === 'on').catch(() => false);
  }

  // Si el correo ya tenía cuenta, Supabase responde igual y no envía nada. No se puede decir sin revelar qué correos están
  // registrados: el aviso que queda en la página sirve para los dos casos.
  redirect('/login?registro=1');
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await forgetThisDevice(supabase);
  await supabase.auth.signOut();
  redirect('/login');
}

export async function requestPasswordResetAction(formData: FormData) {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });

  if (!parsed.success) {
    redirect('/forgot-password?error=' + encodeURIComponent('Ingresa un correo válido.'));
  }

  const supabase = await createSupabaseServerClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  const token = captchaToken(formData);

  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
    ...(token && { captchaToken: token }),
  });

  // El CAPTCHA se comprueba antes de mirar la cuenta: avisar de su rechazo no revela si el correo existe.
  if (error && isCaptchaError(error.message)) {
    redirect('/forgot-password?error=' + encodeURIComponent(CAPTCHA_FAILED));
  }

  // Mismo mensaje exista o no la cuenta — evita revelar qué correos están registrados.
  redirect(
    '/forgot-password?message=' +
      encodeURIComponent('Si el correo existe, te enviamos un enlace para restablecer tu contraseña.'),
  );
}

export async function updatePasswordAction(formData: FormData) {
  const redirectPath = formData.get('redirect_to')?.toString() || '/reset-password';

  const parsed = updatePasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`${redirectPath}?error=${encodeURIComponent(message)}`);
  }

  if (await isLeakedPassword(parsed.data.password)) {
    redirect(`${redirectPath}?error=${encodeURIComponent(LEAKED_PASSWORD)}`);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    redirect(`${redirectPath}?error=${encodeURIComponent(translateAuthError(error.message))}`);
  }

  const successPath = redirectPath === '/app/perfil' ? '/app/perfil' : '/app';
  redirect(`${successPath}?message=${encodeURIComponent('Contraseña actualizada.')}`);
}
