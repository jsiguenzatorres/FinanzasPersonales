import { createClient } from '@supabase/supabase-js';
import { CAPTCHA_FAILED, captchaToken, isCaptchaError } from '@/lib/captcha/config';

/**
 * Comprueba la contraseña que trae el formulario (campo `password`). Usa un cliente aparte para no cambiar la sesión
 * abierta. Devuelve el mensaje de error, o `null` si es correcta.
 */
export async function checkPassword(email: string, formData: FormData): Promise<string | null> {
  const token = captchaToken(formData);
  const checker = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error } = await checker.auth.signInWithPassword({
    email,
    password: String(formData.get('password') ?? ''),
    ...(token && { options: { captchaToken: token } }),
  });
  if (!error) return null;
  return isCaptchaError(error.message) ? CAPTCHA_FAILED : 'La contraseña no es correcta.';
}
