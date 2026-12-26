'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { hasPlus } from '@flowfinance/shared/config';
import { buildFinnSystemPrompt } from '@flowfinance/finn/prompts/system';
import { FINN_TOOLS } from '@flowfinance/finn/tools/definitions';
import { returnUse, takeQuota } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AI_NOT_CONFIGURED_MESSAGE, getFinnClient, isAiConfigured } from './ai-client';
import { buildFinnContext } from './context';
import { aiPermissionError } from './permission';
import { executeFinnTool } from './tools';

/** Mensajes anteriores de la conversación que se le mandan al modelo: los más recientes. */
const HISTORY_MESSAGES = 20;

export async function sendFinnMessageAction(formData: FormData) {
  const message = String(formData.get('message') ?? '').trim();
  const existingConversationId = String(formData.get('conversation_id') ?? '') || null;

  if (!message) {
    redirect('/app/finn' + (existingConversationId ? `?conversation_id=${existingConversationId}` : ''));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const aiOff = await aiPermissionError(supabase, user.id);
  if (aiOff) redirect('/app/finn?error=' + encodeURIComponent(aiOff));

  const { data: profile } = await supabase
    .from('users')
    .select('display_name, country, currency_default, plan, plus_until, is_superadmin')
    .eq('id', user.id)
    .single();

  const plan = hasPlus(profile) ? 'pro' : 'free';
  const back = (error: string) =>
    '/app/finn?' +
    (existingConversationId ? `conversation_id=${existingConversationId}&` : '') +
    'error=' +
    encodeURIComponent(error);

  if (!isAiConfigured()) redirect(back(AI_NOT_CONFIGURED_MESSAGE));

  const quota = await takeQuota(supabase, profile, 'message');
  if (!quota.ok) redirect(back(quota.error));

  let conversationId = existingConversationId;
  if (!conversationId) {
    const { data: conv } = await supabase
      .from('finn_conversations')
      .insert({ user_id: user.id, session_kind: 'chat', model_used: 'gemini-flash-latest' })
      .select('id')
      .single();
    conversationId = conv?.id ?? null;
  }

  if (!conversationId) {
    await returnUse(quota.useId);
    redirect('/app/finn?error=' + encodeURIComponent('No se pudo iniciar la conversación.'));
  }

  const { data: history } = await supabase
    .from('finn_messages')
    .select('role, content')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(HISTORY_MESSAGES);

  const geminiHistory = (history ?? [])
    .reverse()
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
    .map((m) => ({
      role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: m.content! }],
    }));
  // Al cortar por los más recientes puede quedar primero una respuesta sin su pregunta, y Gemini exige empezar por el usuario.
  while (geminiHistory[0]?.role === 'model') geminiHistory.shift();

  await supabase.from('finn_messages').insert({
    conversation_id: conversationId,
    user_id: user.id,
    role: 'user',
    content: message,
  });

  const context = await buildFinnContext(supabase, user.id);

  const systemPrompt = buildFinnSystemPrompt({
    plan,
    displayName: profile?.display_name ?? 'Usuario',
    country: profile?.country ?? 'SV',
    currency: profile?.currency_default ?? 'USD',
    contextJson: JSON.stringify(context, null, 2),
  });

  const client = getFinnClient();

  try {
    const result = await client.chatWithTools({
      systemPrompt,
      history: geminiHistory,
      message,
      tools: FINN_TOOLS,
      executeTool: (name, args) => executeFinnTool(supabase, user.id, name, args),
    });

    await supabase.from('finn_messages').insert({
      conversation_id: conversationId,
      user_id: user.id,
      role: 'assistant',
      content: result.text,
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      model: result.model ?? 'gemini-flash-latest',
    });
  } catch (err) {
    console.error('[FINN chat] error en chatWithTools:', err);
    await returnUse(quota.useId);
    redirect(
      `/app/finn?conversation_id=${conversationId}&error=` +
        encodeURIComponent('MiCartera está tomando una siesta. Reintenta en un momento.'),
    );
  }

  revalidatePath('/app/finn');
  redirect(`/app/finn?conversation_id=${conversationId}`);
}
