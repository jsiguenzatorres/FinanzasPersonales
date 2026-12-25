import type { FunctionDeclaration } from '@google/genai';
import type {
  ChatWithToolsParams,
  ChatWithToolsResult,
  ExtractFromImageParams,
  TranscribeAudioParams,
} from './client';

/**
 * Backend OpenRouter (API compatible con OpenAI) para MiCartera.
 *
 * Es el proveedor PRINCIPAL cuando hay OPENROUTER_API_KEY; Gemini directo queda
 * como respaldo en client.ts (si OpenRouter falla por saldo 402, cuota 429,
 * caída o cualquier otro error). No usa SDK: un fetch al endpoint de chat.
 *
 * Elección de modelos (precios por millón de tokens, OpenRouter, 2026-12-25;
 * mediciones en docs/modelos-ia.md):
 * - Gemma 4 26B ($0.075 / $0.225) para clasificar y leer recibos: igual de
 *   precisa que Haiku en la prueba y cerca de un tercio del costo.
 * - Haiku 5.5 ($0.10 entrada / $0.50 salida, 1M de contexto, herramientas e
 *   imagen) para el chat con herramientas y de respaldo de Gemma. En la evaluación
 *   de AsistentesPersonales (36 casos reales, español, herramientas) sacó 95 %
 *   de calidad y 100 % en herramientas, a ~USD 2 por 1.000 chats.
 * - Gemini 2.5 Flash Lite ($0.10 / $0.40) solo para audio: Haiku no recibe
 *   audio y este es el modelo barato con entrada de audio, herramientas y JSON.
 */

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** Rondas máximas de herramientas por mensaje (mismo tope que el cliente Gemini). */
const MAX_TOOL_ROUNDS = 5;

const REQUEST_TIMEOUT_MS = 60_000;

const JSON_ONLY_SYSTEM = 'Responde únicamente con un objeto JSON válido, sin texto adicional ni bloques de código.';

export interface OpenRouterModels {
  /** Conversación de MiCartera con herramientas. */
  chat: string;
  /** Clasificación JSON corta (categoría de gasto, detección de suscripciones). */
  fast: string;
  /** OCR de recibos (imagen → JSON). */
  vision: string;
  /** Notas de voz → texto. Debe aceptar entrada de audio. */
  audio: string;
}

export const DEFAULT_OPENROUTER_MODELS: OpenRouterModels = {
  chat: 'anthropic/claude-haiku-5.5',
  fast: 'google/gemma-4-26b-a4b-it',
  vision: 'google/gemma-4-26b-a4b-it',
  audio: 'google/gemini-2.5-flash-lite',
};

/** Atiende las tareas sencillas si su modelo no responde o contesta algo que no es JSON. */
const JSON_BACKUP_MODEL = 'anthropic/claude-haiku-5.5';

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

class EmptyAnswerError extends OpenRouterError {}

/**
 * ¿Falló este modelo en concreto? Sí si rechazó la petición o contestó algo que no sirve. Sin clave válida, sin saldo,
 * sin cupo o sin conexión, otro modelo de OpenRouter fallaría igual: ahí toca pasar a Gemini.
 */
function isModelFault(err: unknown): boolean {
  if (err instanceof SyntaxError || err instanceof EmptyAnswerError) return true;
  return err instanceof OpenRouterError && [400, 404, 413, 422].includes(err.status ?? 0);
}

type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'input_audio'; input_audio: { data: string; format: string } };

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type Message =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface OpenAiTool {
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}

interface CompletionResponse {
  choices?: Array<{ message?: { content?: string | null; tool_calls?: ToolCall[] } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string; code?: number | string };
}

/**
 * Convierte un schema de Gemini (`Type.OBJECT` = 'OBJECT', `format: 'enum'`) a
 * JSON Schema estándar: tipos en minúscula y sin el `format: 'enum'` propio de
 * Gemini. Las claves dentro de `properties` son nombres de parámetros, no
 * palabras clave del schema, así que no se interpretan.
 */
function toJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toJsonSchema);
  if (!schema || typeof schema !== 'object') return schema;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'format' && value === 'enum') continue;
    if (key === 'type' && typeof value === 'string') {
      out[key] = value.toLowerCase();
    } else if (key === 'properties' && value && typeof value === 'object') {
      out[key] = Object.fromEntries(Object.entries(value).map(([name, prop]) => [name, toJsonSchema(prop)]));
    } else {
      out[key] = toJsonSchema(value);
    }
  }
  return out;
}

export function toOpenAiTools(declarations: FunctionDeclaration[]): OpenAiTool[] {
  return declarations.map((d) => ({
    type: 'function' as const,
    function: {
      name: d.name ?? '',
      description: d.description ?? '',
      parameters: d.parameters ? toJsonSchema(d.parameters) : { type: 'object', properties: {} },
    },
  }));
}

/** Formato de `input_audio` que OpenRouter espera según el mime del audio. */
export function audioFormatFromMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('aac')) return 'aac';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('flac')) return 'flac';
  if (m.includes('aiff')) return 'aiff';
  return 'mp3';
}

/** Parsea JSON que el modelo pudo envolver en ```json … ``` o rodear de texto. */
export function parseJsonLoose<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  const candidate = fenced ? fenced[1]! : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch (err) {
    const block = candidate.match(/\{[\s\S]*\}/);
    if (block) return JSON.parse(block[0]) as T;
    throw err;
  }
}

function mergeModels(overrides?: Partial<OpenRouterModels>): OpenRouterModels {
  const merged = { ...DEFAULT_OPENROUTER_MODELS };
  for (const key of Object.keys(merged) as Array<keyof OpenRouterModels>) {
    const value = overrides?.[key];
    if (typeof value === 'string' && value.trim()) merged[key] = value.trim();
  }
  return merged;
}

export interface OpenRouterBackend {
  chat(prompt: string): Promise<string>;
  classifyJson<T>(prompt: string): Promise<T>;
  chatWithTools(params: ChatWithToolsParams): Promise<ChatWithToolsResult>;
  extractFromImage<T>(params: ExtractFromImageParams): Promise<T>;
  transcribeAudio(params: TranscribeAudioParams): Promise<string>;
}

export function createOpenRouterBackend(opts: {
  apiKey: string;
  models?: Partial<OpenRouterModels>;
}): OpenRouterBackend {
  const models = mergeModels(opts.models);

  async function complete(params: {
    model: string;
    messages: Message[];
    tools?: OpenAiTool[];
    toolChoice?: 'none';
    temperature?: number;
    maxTokens?: number;
    json?: boolean;
    /** Modelo que OpenRouter prueba si el principal falla o está saturado. */
    backup?: string;
  }): Promise<CompletionResponse> {
    const body: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      // Son finanzas de personas: solo proveedores que no guardan ni entrenan con lo que se les envía. Los modelos
      // «:free» sí entrenan, así que con esto OpenRouter los rechaza (ver docs/modelos-ia.md).
      provider: { data_collection: 'deny' },
    };
    if (params.temperature !== undefined) body.temperature = params.temperature;
    if (params.maxTokens !== undefined) body.max_tokens = params.maxTokens;
    if (params.tools && params.tools.length > 0) body.tools = params.tools;
    if (params.toolChoice) body.tool_choice = params.toolChoice;
    if (params.json) {
      body.response_format = { type: 'json_object' };
      // Sin razonar antes: en estas tareas no mejora el resultado y consume el tope de respuesta.
      body.reasoning = { enabled: false };
    }
    if (params.backup && params.backup !== params.model) body.models = [params.model, params.backup];

    let res: Response;
    try {
      res = await fetch(OPENROUTER_CHAT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new OpenRouterError(`OpenRouter ${params.model}: sin respuesta (${err instanceof Error ? err.message : err})`);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new OpenRouterError(`OpenRouter ${params.model} respondió ${res.status}: ${text.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as CompletionResponse;
    if (data.error) {
      const code = typeof data.error.code === 'number' ? data.error.code : undefined;
      throw new OpenRouterError(`OpenRouter ${params.model}: ${data.error.message ?? 'error sin detalle'}`, code);
    }
    return data;
  }

  function textOf(data: CompletionResponse, model: string): string {
    const text = data.choices?.[0]?.message?.content;
    if (!text || !text.trim()) throw new EmptyAnswerError(`OpenRouter ${model} no devolvió contenido`);
    return text;
  }

  async function chat(prompt: string): Promise<string> {
    const data = await complete({ model: models.chat, messages: [{ role: 'user', content: prompt }] });
    return textOf(data, models.chat);
  }

  /**
   * Pide un JSON. OpenRouter ya pasa solo al respaldo si el modelo está caído o saturado (`backup`), pero no si este
   * rechaza la petición o contesta algo ilegible: en esos dos casos se le pide aquí, una sola vez.
   */
  async function completeJson<T>(params: { model: string; messages: Message[]; maxTokens: number }): Promise<T> {
    const request = { ...params, temperature: 0.1, json: true };
    try {
      const data = await complete({ ...request, backup: JSON_BACKUP_MODEL });
      return parseJsonLoose<T>(textOf(data, params.model));
    } catch (err) {
      if (params.model === JSON_BACKUP_MODEL || !isModelFault(err)) throw err;
      console.warn(`[FINN] ${params.model} no sirvió para esta petición, probando ${JSON_BACKUP_MODEL}`);
      const retry = await complete({ ...request, model: JSON_BACKUP_MODEL });
      return parseJsonLoose<T>(textOf(retry, JSON_BACKUP_MODEL));
    }
  }

  async function classifyJson<T>(prompt: string): Promise<T> {
    return completeJson<T>({
      model: models.fast,
      messages: [
        { role: 'system', content: JSON_ONLY_SYSTEM },
        { role: 'user', content: prompt },
      ],
      maxTokens: 300,
    });
  }

  async function extractFromImage<T>(params: ExtractFromImageParams): Promise<T> {
    return completeJson<T>({
      model: models.vision,
      messages: [
        { role: 'system', content: JSON_ONLY_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:${params.mimeType};base64,${params.imageBase64}` } },
            { type: 'text', text: params.prompt },
          ],
        },
      ],
      maxTokens: 1500,
    });
  }

  async function transcribeAudio(params: TranscribeAudioParams): Promise<string> {
    const data = await complete({
      model: models.audio,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'input_audio', input_audio: { data: params.audioBase64, format: audioFormatFromMime(params.mimeType) } },
            {
              type: 'text',
              text: 'Transcribe exactamente lo que dice este audio, en español. Responde SOLO con la transcripción, sin comentarios ni formato adicional.',
            },
          ],
        },
      ],
      temperature: 0,
    });
    return (data.choices?.[0]?.message?.content ?? '').trim();
  }

  /**
   * Conversación con function calling: si el modelo pide herramientas, las
   * ejecuta con executeTool() y le devuelve los resultados, hasta MAX_TOOL_ROUNDS
   * vueltas. En la última vuelta fuerza una respuesta de texto (tool_choice none).
   */
  async function chatWithTools(params: ChatWithToolsParams): Promise<ChatWithToolsResult> {
    const tools = toOpenAiTools(params.tools);
    const messages: Message[] = [
      { role: 'system', content: params.systemPrompt },
      ...params.history.map(
        (h): Message => ({
          role: h.role === 'model' ? 'assistant' : 'user',
          content: h.parts.map((p) => p.text).join(''),
        }),
      ),
      { role: 'user', content: params.message },
    ];

    const toolCalls: ChatWithToolsResult['toolCalls'] = [];
    let tokensIn = 0;
    let tokensOut = 0;

    for (let round = 0; ; round++) {
      const lastRound = round >= MAX_TOOL_ROUNDS;
      const data = await complete({
        model: models.chat,
        messages,
        tools,
        toolChoice: lastRound && tools.length > 0 ? 'none' : undefined,
      });
      tokensIn += data.usage?.prompt_tokens ?? 0;
      tokensOut += data.usage?.completion_tokens ?? 0;

      const message = data.choices?.[0]?.message;
      const calls = message?.tool_calls ?? [];

      if (lastRound || calls.length === 0) {
        return { text: message?.content ?? '', toolCalls, tokensIn, tokensOut, model: models.chat };
      }

      messages.push({ role: 'assistant', content: message?.content ?? null, tool_calls: calls });

      const results = await Promise.all(
        calls.map(async (call): Promise<Message> => {
          let args: Record<string, unknown> = {};
          try {
            args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
          } catch {
            args = {};
          }
          const output = await params.executeTool(call.function.name, args);
          toolCalls.push({ name: call.function.name, input: args, output });
          return { role: 'tool', tool_call_id: call.id, content: JSON.stringify(output ?? null) };
        }),
      );
      messages.push(...results);
    }
  }

  return { chat, classifyJson, chatWithTools, extractFromImage, transcribeAudio };
}
