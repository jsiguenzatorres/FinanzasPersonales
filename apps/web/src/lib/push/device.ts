import { cookies } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';

/** Guarda en este navegador cuál de las filas de `devices` es la suya. No es un secreto ni da acceso a nada. */
const COOKIE = 'nc_avisos';
/** Lo máximo que permite Chrome. */
const MAX_AGE = 400 * 86_400;

export async function thisDeviceId(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function rememberThisDevice(id: string): Promise<void> {
  (await cookies()).set(COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

/** Al apagar los avisos o cerrar sesión: quien use después este teléfono no debe ver los avisos de otra persona. */
export async function forgetThisDevice(supabase: SupabaseClient<Database>): Promise<boolean> {
  try {
    const id = await thisDeviceId();
    if (!id) return true;
    const { error } = await supabase.from('devices').delete().eq('id', id);
    if (error) return false;
    (await cookies()).delete(COOKIE);
    return true;
  } catch {
    return false;
  }
}
