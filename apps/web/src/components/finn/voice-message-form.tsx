'use client';

import { useState } from 'react';
import { Input } from '@flowfinance/ui';
import { sendFinnMessageAction } from '@/lib/finn/chat';
import { SubmitButton } from '@/components/submit-button';
import { TypingIndicator } from '@/components/finn/typing-indicator';
import { MicButton } from '@/components/finn/mic-button';
import { useVoiceNote } from '@/components/finn/use-voice-note';
import { AiAssistNote } from '@/components/finn/ai-assist-note';

export function VoiceMessageForm({ conversationId }: { conversationId: string | null }) {
  const [message, setMessage] = useState('');
  const { isRecording, isProcessing, voiceError, toggleRecording } = useVoiceNote((text) =>
    setMessage((prev) => (prev ? `${prev} ${text}` : text)),
  );

  return (
    <div className="mt-4 space-y-2">
      <form action={sendFinnMessageAction} className="space-y-2">
        <TypingIndicator />
        <div className="flex gap-2">
          <input type="hidden" name="conversation_id" value={conversationId ?? ''} />
          <Input
            name="message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={isRecording ? 'Escuchando...' : 'Escribe o graba una nota de voz...'}
            required
            disabled={isRecording}
            className="flex-1"
          />
          <MicButton isRecording={isRecording} isProcessing={isProcessing} onClick={toggleRecording} />
          <SubmitButton disabled={isRecording || isProcessing}>Enviar</SubmitButton>
        </div>
      </form>
      <AiAssistNote>Usa IA: enviar gasta 1 mensaje; cada nota de voz, 1 ayuda de tu plan.</AiAssistNote>
      {isProcessing && <p className="text-xs text-muted-foreground">Transcribiendo tu nota de voz...</p>}
      {voiceError && <p className="text-xs text-ff-red">{voiceError}</p>}
    </div>
  );
}
