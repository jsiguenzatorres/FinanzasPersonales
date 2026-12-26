'use server';

import { randomUUID } from 'node:crypto';
import { RECEIPT_OCR_PROMPT, receiptOcrSchema, type ReceiptOcrData } from '@flowfinance/finn/prompts/extract-receipt';
import { getFinnClient, isAiConfigured } from '@/lib/finn/ai-client';
import { takeAiUse } from '@/lib/finn/daily-limit';
import { aiPermissionError } from '@/lib/finn/permission';
import { returnUse, takeQuota } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type ScanReceiptResult =
  | { ok: true; data: ReceiptOcrData; receiptPath: string }
  | { ok: false; error: string };

/**
 * Invocada directamente (RPC-style) desde el cliente, no vía <form action>.
 * Sube la imagen a Storage y la envía a Gemini multimodal para extraer datos.
 */
export async function scanReceiptAction(formData: FormData): Promise<ScanReceiptResult> {
  const file = formData.get('receipt');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: 'No se recibió ninguna imagen.' };
  }

  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: 'La imagen no puede superar 5MB.' };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'No autenticado.' };
  }

  if (!isAiConfigured()) {
    return { ok: false, error: 'OCR no está configurado (falta OPENROUTER_API_KEY o GEMINI_API_KEY).' };
  }

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) return { ok: false, error: aiOff };

  const { data: profile } = await supabase
    .from('users')
    .select('plan, plus_until, is_superadmin')
    .eq('id', user.id)
    .single();

  // El tope diario es contra el abuso: cuenta también las lecturas que fallan, que no gastan cupo del mes.
  if (!profile?.is_superadmin) {
    const limited = takeAiUse(user.id, 'receipt');
    if (limited) return { ok: false, error: limited };
  }

  const quota = await takeQuota(supabase, profile, 'receipt');
  if (!quota.ok) return { ok: false, error: quota.error };

  // Del cupo del mes solo quedan descontadas las lecturas que salen bien.
  const failed = async (error: string): Promise<ScanReceiptResult> => {
    await returnUse(quota.useId);
    return { ok: false, error };
  };

  const arrayBuffer = await file.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');

  const client = getFinnClient();

  let extracted: unknown;
  try {
    extracted = await client.extractFromImage({
      imageBase64: base64,
      mimeType: file.type || 'image/jpeg',
      prompt: RECEIPT_OCR_PROMPT,
    });
  } catch {
    return failed('No pude leer el recibo. Intenta con otra foto o captura manual.');
  }

  const parsed = receiptOcrSchema.safeParse(extracted);
  if (!parsed.success) {
    return failed('El recibo no se pudo interpretar correctamente. Intenta otra foto.');
  }

  if (parsed.data.total <= 0) {
    return failed('No detecté un recibo válido en la imagen. Intenta otra foto o captura manual.');
  }

  const path = `${user.id}/${randomUUID()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from('receipts')
    .upload(path, arrayBuffer, { contentType: file.type || 'image/jpeg' });

  if (uploadError) {
    return failed('No se pudo guardar la imagen del recibo.');
  }

  return { ok: true, data: parsed.data, receiptPath: path };
}
