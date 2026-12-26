'use client';

import { useRef, useState } from 'react';
import { transcribeAudioAction } from '@/lib/finn/transcribe';
import { blobToBase64, blobToMp3 } from '@/lib/audio/encode-mp3';

/** MediaRecorder no puede grabar directo a un formato que Gemini acepte en
 * todos los navegadores — mp4/aac si el navegador lo soporta (Safari), si
 * no cae a webm/opus (Chrome/Firefox) y se convierte a mp3 después. */
function pickRecorderMimeType(): string {
  const preferred = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
  for (const type of preferred) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

/** Graba una nota de voz y entrega su texto para que el usuario lo revise: nunca envía nada solo. */
export function useVoiceNote(onText: (text: string) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  async function startRecording() {
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => void handleRecordingStopped(recorder.mimeType || mimeType);

      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      setVoiceError('No pude acceder al micrófono. Revisa los permisos del navegador.');
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setIsRecording(false);
  }

  async function handleRecordingStopped(recordedMimeType: string) {
    setIsProcessing(true);
    try {
      const rawBlob = new Blob(chunksRef.current, { type: recordedMimeType || 'audio/webm' });
      const needsConversion = !recordedMimeType.includes('mp4') && !recordedMimeType.includes('mpeg');
      const mp3Blob = needsConversion ? await blobToMp3(rawBlob) : rawBlob;
      const mimeType = needsConversion ? 'audio/mp3' : recordedMimeType;

      const base64 = await blobToBase64(mp3Blob);
      const result = await transcribeAudioAction(base64, mimeType);

      if (!result.ok) {
        setVoiceError(result.error);
        return;
      }
      onText(result.text);
    } catch {
      setVoiceError('No se pudo procesar el audio. Intenta de nuevo o escribe.');
    } finally {
      setIsProcessing(false);
    }
  }

  return {
    isRecording,
    isProcessing,
    voiceError,
    toggleRecording: () => (isRecording ? stopRecording() : void startRecording()),
  };
}
