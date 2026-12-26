'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { CAPTCHA_FAILED, captchaToken, isCaptchaError } from '@/lib/captcha/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { checkPassword } from './check-password';
import { explainPasskeyError } from './passkeys';
import { needsSecondStep } from './second-step';

const PAGE = '/app/configuracion/seguridad';
const BAD_ANSWER = 'El dispositivo dio una respuesta que no entendemos. Prueba otra vez.';

type Failure = { ok: false; error: string };

/** Lo que devuelve el navegador. Quien lo comprueba es Supabase; aquí solo se descarta lo que no tiene forma. */
const answerSchema = z.object({
  challengeId: z.string().min(1).max(200),
  credential: z.object({
    id: z.string().min(1).max(4000),
    rawId: z.string().min(1).max(4000),
    type: z.literal('public-key'),
    response: z.record(z.string(), z.unknown()),
    clientExtensionResults: z.record(z.string(), z.unknown()),
    authenticatorAttachment: z.string().max(40).optional(),
  }),
});
export type PasskeyAnswer = z.infer<typeof answerSchema>;

/** Paso 1 para entrar: pide a Supabase el reto que firmará el dispositivo. No dice nada de ninguna cuenta. */
export async function startPasskeySignInAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.passkey.startAuthentication({
    options: { captchaToken: captchaToken(formData) },
  });
  if (error) {
    const message = isCaptchaError(error.message) ? CAPTCHA_FAILED : explainPasskeyError(error);
    return { ok: false as const, error: message };
  }
  return { ok: true as const, challengeId: data.challenge_id, options: data.options };
}

/** Paso 2 para entrar: Supabase comprueba la firma y abre la sesión. */
export async function finishPasskeySignInAction(answer: PasskeyAnswer): Promise<Failure> {
  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return { ok: false, error: BAD_ANSWER };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.passkey.verifyAuthentication(parsed.data as never);
  if (error) return { ok: false, error: explainPasskeyError(error) };

  // La huella reemplaza a la contraseña, no al código: quien activó los dos pasos todavía debe escribirlo.
  if (data.user && needsSecondStep(data.user, data.session?.access_token)) {
    redirect('/verificar?next=/app');
  }
  redirect('/app');
}

/** Una acción se puede llamar desde cualquier dirección, también las que el middleware deja abiertas. */
async function signedIn() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect('/login');
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (needsSecondStep(user, session?.access_token)) {
    redirect(`/verificar?next=${encodeURIComponent(PAGE)}`);
  }
  return { supabase, email: user.email };
}

/**
 * Paso 1 para agregar un dispositivo. Pide la contraseña: sin eso, quien encuentre la sesión abierta un momento podría
 * dejar agregado su propio teléfono y volver a entrar cuando quiera.
 */
export async function startPasskeyRegistrationAction(formData: FormData) {
  const { supabase, email } = await signedIn();
  const wrong = await checkPassword(email, formData);
  if (wrong) return { ok: false as const, error: wrong };

  const { data, error } = await supabase.auth.passkey.startRegistration();
  if (error) return { ok: false as const, error: explainPasskeyError(error) };
  return { ok: true as const, challengeId: data.challenge_id, options: data.options };
}

export async function finishPasskeyRegistrationAction(
  answer: PasskeyAnswer,
): Promise<{ ok: true } | Failure> {
  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return { ok: false, error: BAD_ANSWER };

  const { supabase } = await signedIn();
  const { error } = await supabase.auth.passkey.verifyRegistration(parsed.data as never);
  if (error) return { ok: false, error: explainPasskeyError(error) };
  revalidatePath(PAGE);
  return { ok: true };
}

/** Quitar no pide la contraseña: solo cierra una puerta, y la contraseña sigue sirviendo para entrar. */
export async function removePasskeyAction(passkeyId: string): Promise<{ ok: true } | Failure> {
  const { supabase } = await signedIn();
  const { error } = await supabase.auth.passkey.delete({ passkeyId: String(passkeyId) });
  if (error) return { ok: false, error: explainPasskeyError(error) };
  revalidatePath(PAGE);
  return { ok: true };
}
