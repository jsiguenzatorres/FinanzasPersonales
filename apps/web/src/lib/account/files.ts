import type { SupabaseClient } from '@supabase/supabase-js';

/** Buckets con archivos de usuarios, siempre bajo una carpeta con su id. */
export const USER_BUCKETS = ['receipts', 'attachments'] as const;

const PAGE = 100;

/** Borra todos los archivos de un usuario. Lanza un error si queda alguno: así la cuenta no se borra a medias. */
export async function deleteUserFiles(admin: Pick<SupabaseClient, 'storage'>, userId: string): Promise<void> {
  for (const bucket of USER_BUCKETS) {
    for (;;) {
      const { data, error } = await admin.storage.from(bucket).list(userId, { limit: PAGE });
      if (error) throw new Error(`No se pudieron leer los archivos de ${bucket}.`);
      if (data.length === 0) break;
      const removed = await admin.storage.from(bucket).remove(data.map((file) => `${userId}/${file.name}`));
      // Sin avance se quedaría pidiendo la misma página para siempre.
      if (removed.error || removed.data.length === 0) throw new Error(`No se pudieron borrar los archivos de ${bucket}.`);
    }
  }
}
