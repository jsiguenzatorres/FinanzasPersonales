'use server';

import { returnUse, takeAssist } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { takeAiUse } from './daily-limit';
import { aiPermissionError } from './permission';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from './ai-client';

export type TranscribeResult = { ok: true; text: string } | { ok: false; error: string };

/**
 * Transcribe una nota de voz corta a texto — llamada directamente desde un
 * Client Component (no es un <form action>, así que devuelve un resultado en
 * vez de hacer redirect()). El texto resultante llena el campo de mensaje
 * para que el usuario lo revise antes de enviarlo; nunca se envía solo.
 */
export async function transcribeAudioAction(audioBase64: string, mimeType: string): Promise<TranscribeResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };
  }

  if (!isAiConfigured()) {
    return { ok: false, error: AI_NOT_CONFIGURED_MESSAGE };
  }

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const limited = takeAiUse(user.id, 'voiceNote');
  if (limited) return { ok: false, error: limited };

  const quota = await takeAssist(supabase, user.id);
  if (!quota.ok) return { ok: false, error: quota.error };

  const client = getFinnClient();

  try {
    const text = await client.transcribeAudio({ audioBase64, mimeType });
    if (!text) {
      await returnUse(quota.useId);
      return { ok: false, error: 'No entendí el audio. Intenta de nuevo o escribe tu pregunta.' };
    }
    return { ok: true, text };
  } catch (err) {
    console.error('[MiCartera transcribe] error:', err);
    await returnUse(quota.useId);
    return { ok: false, error: 'No se pudo transcribir el audio. Intenta de nuevo.' };
  }
}
