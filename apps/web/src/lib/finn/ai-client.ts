import { createFinnClient, type FinnClient } from '@flowfinance/finn/client';

/** Mensaje estándar cuando no hay ningún proveedor de IA configurado. */
export const AI_NOT_CONFIGURED_MESSAGE = 'Neto no está configurado (falta OPENROUTER_API_KEY o GEMINI_API_KEY).';

/** true si hay al menos un proveedor de IA: OpenRouter (principal) o Gemini (respaldo). */
export function isAiConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY);
}

/**
 * Cliente de IA de Neto: OpenRouter principal y Gemini directo de respaldo si
 * OpenRouter falla (saldo, cuota o caída). Los modelos de OpenRouter se pueden
 * cambiar por tarea con OPENROUTER_MODEL_CHAT / _FAST / _VISION / _AUDIO.
 * Llamar solo después de comprobar isAiConfigured().
 */
export function getFinnClient(): FinnClient {
  return createFinnClient({
    openRouterApiKey: process.env.OPENROUTER_API_KEY,
    openRouterModels: {
      chat: process.env.OPENROUTER_MODEL_CHAT,
      fast: process.env.OPENROUTER_MODEL_FAST,
      vision: process.env.OPENROUTER_MODEL_VISION,
      audio: process.env.OPENROUTER_MODEL_AUDIO,
    },
    apiKey: process.env.GEMINI_API_KEY,
    nvidiaApiKey: process.env.NVIDIA_API_KEY,
  });
}
