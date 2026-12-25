'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { safePath } from './safe-path';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const PAGE = '/app/configuracion/seguridad';
/** Dos, para que perder un teléfono no deje a nadie afuera. */
const MAX_DEVICES = 2;

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Failure = { ok: false; error: string };

const WRONG_CODE = 'Ese código no es válido. Escribe el que ves ahora en tu aplicación.';

function explain(message: string): string {
  if (/invalid totp|invalid.*code|challenge.*expired/i.test(message)) return WRONG_CODE;
  if (/rate limit|too many/i.test(message))
    return 'Demasiados intentos. Espera un minuto y prueba otra vez.';
  return 'No se pudo completar. Prueba otra vez en un momento.';
}

const readCode = (value: FormDataEntryValue | string | null) => {
  const code = String(value ?? '').replace(/\s/g, '');
  return /^\d{6}$/.test(code) ? code : null;
};

/** Prueba el código con cada dispositivo de la cuenta: la persona no tiene que decir cuál está usando. */
async function checkCode(supabase: Client, code: string): Promise<{ ok: true } | Failure> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return { ok: false, error: explain(error.message) };
  let failure = WRONG_CODE;
  for (const factor of data.totp) {
    const { error: wrong } = await supabase.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code,
    });
    if (!wrong) return { ok: true };
    failure = explain(wrong.message);
  }
  return { ok: false, error: failure };
}

/** Segundo paso al iniciar sesión. */
export async function verifySecondStepAction(formData: FormData) {
  const next = safePath(formData.get('next')?.toString());
  const back = (error: string) =>
    redirect(`/verificar?next=${encodeURIComponent(next)}&error=${encodeURIComponent(error)}`);

  const code = readCode(formData.get('code'));
  if (!code) return back('El código tiene 6 números.');

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const result = await checkCode(supabase, code);
  if (!result.ok) return back(result.error);
  redirect(next);
}

/** Empieza a agregar un dispositivo. No cuenta hasta que se confirme con un código. */
export async function startSecondStepAction(): Promise<
  { ok: true; factorId: string; qr: string; secret: string } | Failure
> {
  const supabase = await createSupabaseServerClient();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { ok: false, error: explain(listError.message) };
  if (factors.totp.length >= MAX_DEVICES) {
    return { ok: false, error: `Puedes tener hasta ${MAX_DEVICES} dispositivos.` };
  }
  // Los que se empezaron y no se confirmaron estorban: Supabase no deja repetir el nombre.
  for (const factor of factors.all.filter((f) => f.status !== 'verified')) {
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const names = new Set(factors.totp.map((f) => f.friendly_name));
  const friendlyName = ['Dispositivo 1', 'Dispositivo 2'].find((name) => !names.has(name));
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'NovaCashtera',
    friendlyName,
  });
  if (error) return { ok: false, error: explain(error.message) };
  // El dibujo llega como texto SVG; en base64 ningún carácter suyo (como «#») lo corta.
  const svg = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, '');
  const qr = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return { ok: true, factorId: data.id, qr, secret: data.totp.secret };
}

export async function confirmSecondStepAction(
  factorId: string,
  rawCode: string,
): Promise<{ ok: true } | Failure> {
  const code = readCode(rawCode);
  if (!code) return { ok: false, error: 'El código tiene 6 números.' };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ok: false, error: explain(error.message) };
  revalidatePath(PAGE);
  return { ok: true };
}

/** Quitar un dispositivo pide un código vigente: que alguien encuentre la sesión abierta no basta para apagarlo. */
export async function removeSecondStepAction(
  factorId: string,
  rawCode: string,
): Promise<{ ok: true } | Failure> {
  const code = readCode(rawCode);
  if (!code) return { ok: false, error: 'El código tiene 6 números.' };
  const supabase = await createSupabaseServerClient();
  const checked = await checkCode(supabase, code);
  if (!checked.ok) return checked;
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { ok: false, error: explain(error.message) };
  // El token dice cómo se inició la sesión: se renueva para que refleje el cambio.
  await supabase.auth.refreshSession();
  revalidatePath(PAGE);
  return { ok: true };
}
