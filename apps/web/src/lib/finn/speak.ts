'use server';

import { createFinnTtsClient } from '@flowfinance/finn/tts';
import { returnUse, takeAssist } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { takeAiUse } from './daily-limit';
import { aiPermissionError } from './permission';

/** Google cobra por carácter y rechaza más de 5,000 bytes; con tildes, 4,000 caracteres caben. */
const MAX_CHARS = 4000;

export type SpeakResult = { ok: true; audioBase64: string } | { ok: false; error: string };

/**
 * Convierte un mensaje de MiCartera a audio (español latino, es-US-Neural2) —
 * llamada bajo demanda cuando el usuario pulsa "escuchar" en un mensaje, no
 * automática (el redirect de sendFinnMessageAction recarga la página, y los
 * navegadores bloquean el autoplay que no viene de un gesto directo del
 * usuario en ESE render — mejor un botón explícito que confiar en eso).
 */
export async function speakTextAction(text: string): Promise<SpeakResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };
  }

  const credentialsJson = process.env.GOOGLE_CLOUD_TTS_CREDENTIALS;
  if (!credentialsJson) {
    return { ok: false, error: 'La voz de MiCartera todavía no está configurada.' };
  }

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const limited = takeAiUse(user.id, 'listen');
  if (limited) return { ok: false, error: limited };

  const quota = await takeAssist(supabase, user.id);
  if (!quota.ok) return { ok: false, error: quota.error };

  try {
    const tts = createFinnTtsClient({ serviceAccountJson: credentialsJson });
    const audioBuffer = await tts.synthesizeSpeech({ text: text.slice(0, MAX_CHARS) });
    return { ok: true, audioBase64: audioBuffer.toString('base64') };
  } catch (err) {
    console.error('[MiCartera speak] error:', err);
    await returnUse(quota.useId);
    return { ok: false, error: 'No se pudo generar el audio. Intenta de nuevo.' };
  }
}
