import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const geminiGenerate = vi.hoisted(() => vi.fn());

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: geminiGenerate };
    chats = { create: vi.fn() };
  },
}));

import { createFinnClient } from './client';
import { audioFormatFromMime, DEFAULT_OPENROUTER_MODELS, toOpenAiTools } from './openrouter';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function completion(content: string | null, extra: Record<string, unknown> = {}, usage = { prompt_tokens: 10, completion_tokens: 5 }) {
  return { choices: [{ message: { content, ...extra } }], usage };
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  geminiGenerate.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface RequestBody {
  model: string;
  tool_choice?: string;
  messages: Array<{ role: string; content: unknown; tool_call_id?: string }>;
}

function lastRequestBody(): RequestBody {
  const call = fetchMock.mock.calls.at(-1)!;
  return JSON.parse((call[1] as RequestInit).body as string) as RequestBody;
}

describe('createFinnClient', () => {
  it('exige al menos un proveedor', () => {
    expect(() => createFinnClient({})).toThrow(/OPENROUTER_API_KEY o GEMINI_API_KEY/);
  });

  it('clasifica con Gemma en OpenRouter, Haiku de respaldo, y no toca Gemini cuando responde bien', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(completion('```json\n{"category_name":"Comida"}\n```')));
    const client = createFinnClient({ openRouterApiKey: 'or-key', apiKey: 'g-key' });

    const result = await client.classifyJson<{ category_name: string }>('clasifica');

    expect(result).toEqual({ category_name: 'Comida' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(lastRequestBody()).toMatchObject({
      model: 'google/gemma-4-26b-a4b-it',
      models: ['google/gemma-4-26b-a4b-it', 'anthropic/claude-haiku-5.5'],
      reasoning: { enabled: false },
    });
    expect(geminiGenerate).not.toHaveBeenCalled();
  });

  it('si Gemma contesta algo que no es JSON, lo pide una vez a Haiku', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(completion('No estoy seguro')))
      .mockResolvedValueOnce(jsonResponse(completion('{"total":5}')));
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    const receipt = { imageBase64: 'AAAA', mimeType: 'image/jpeg', prompt: 'lee' };
    await expect(client.extractFromImage(receipt)).resolves.toEqual({ total: 5 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lastRequestBody().model).toBe('anthropic/claude-haiku-5.5');
  });

  it('si el modelo rechaza la petición, la atiende Haiku sin pasar a Gemini', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Reasoning is mandatory' } }, 400))
      .mockResolvedValueOnce(jsonResponse(completion('{"a":1}')));
    const client = createFinnClient({ openRouterApiKey: 'or-key', apiKey: 'g-key' });

    await expect(client.classifyJson('x')).resolves.toEqual({ a: 1 });
    expect(lastRequestBody().model).toBe('anthropic/claude-haiku-5.5');
    expect(geminiGenerate).not.toHaveBeenCalled();
  });

  it('sin saldo no insiste con otro modelo de OpenRouter', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: 'Insufficient credits' } }, 402));
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    await expect(client.classifyJson('x')).rejects.toThrow(/402/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('solo acepta proveedores que no guardan ni entrenan con los datos', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(completion('{"ok":true}')));
    await createFinnClient({ openRouterApiKey: 'or-key' }).classifyJson('x');
    expect(lastRequestBody()).toMatchObject({ provider: { data_collection: 'deny' } });
  });

  it('cae a Gemini directo cuando OpenRouter responde 402 (saldo agotado)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'Insufficient credits' } }, 402));
    geminiGenerate.mockResolvedValueOnce({ text: '{"via":"gemini"}' });
    const client = createFinnClient({ openRouterApiKey: 'or-key', apiKey: 'g-key' });

    const result = await client.classifyJson<{ via: string }>('clasifica');

    expect(result).toEqual({ via: 'gemini' });
    expect(geminiGenerate).toHaveBeenCalledTimes(1);
  });

  it('cae a Gemini también cuando OpenRouter responde 429 o no contesta', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'rate limited' } }, 429));
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    geminiGenerate.mockResolvedValue({ text: '{"ok":true}' });
    const client = createFinnClient({ openRouterApiKey: 'or-key', apiKey: 'g-key' });

    await expect(client.classifyJson('a')).resolves.toEqual({ ok: true });
    await expect(client.classifyJson('b')).resolves.toEqual({ ok: true });
    expect(geminiGenerate).toHaveBeenCalledTimes(2);
  });

  it('propaga el error de OpenRouter si no hay Gemini de respaldo', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'Insufficient credits' } }, 402));
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    await expect(client.classifyJson('x')).rejects.toThrow(/402/);
  });

  it('sin OpenRouter usa solo Gemini, como antes', async () => {
    geminiGenerate.mockResolvedValueOnce({ text: '{"via":"gemini"}' });
    const client = createFinnClient({ apiKey: 'g-key' });

    await expect(client.classifyJson('x')).resolves.toEqual({ via: 'gemini' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('el itinerario con Maps exige Gemini y nunca pasa por OpenRouter', async () => {
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    await expect(client.generateGroundedItinerary('Roma')).rejects.toThrow(/GEMINI_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('los modelos configurados cambian la petición y los vacíos usan el valor por defecto', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(completion('{"a":1}')));
    const client = createFinnClient({
      openRouterApiKey: 'or-key',
      openRouterModels: { fast: 'qwen/qwen3.7-flash', vision: '  ', chat: undefined },
    });

    await client.classifyJson('x');
    expect(lastRequestBody().model).toBe('qwen/qwen3.7-flash');

    await client.extractFromImage({ imageBase64: 'AAAA', mimeType: 'image/jpeg', prompt: 'lee' });
    const body = lastRequestBody();
    expect(body.model).toBe(DEFAULT_OPENROUTER_MODELS.vision);
    expect((body.messages.at(-1)!.content as unknown[])[0]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,AAAA' },
    });
  });

  it('la transcripción manda el audio con el formato correcto', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(completion('  hola mundo  ')));
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    await expect(client.transcribeAudio({ audioBase64: 'QUJD', mimeType: 'audio/mp3' })).resolves.toBe('hola mundo');
    const body = lastRequestBody();
    expect(body.model).toBe('google/gemini-2.5-flash-lite');
    expect((body.messages[0]!.content as unknown[])[0]).toEqual({ type: 'input_audio', input_audio: { data: 'QUJD', format: 'mp3' } });
  });
});

describe('chatWithTools por OpenRouter', () => {
  const tools = [
    {
      name: 'get_goals',
      description: 'Metas',
      parameters: {
        type: 'OBJECT',
        properties: { status: { type: 'STRING', format: 'enum', enum: ['active', 'all'] } },
      },
    },
  ] as never;

  it('ejecuta las herramientas pedidas, suma los tokens de todas las vueltas y devuelve el modelo', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          completion(
            null,
            { tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_goals', arguments: '{"status":"active"}' } }] },
            { prompt_tokens: 100, completion_tokens: 10 },
          ),
        ),
      )
      .mockResolvedValueOnce(jsonResponse(completion('Tienes 2 metas activas.', {}, { prompt_tokens: 150, completion_tokens: 20 })));
    const executeTool = vi.fn().mockResolvedValue({ goals: [{ name: 'Viaje' }, { name: 'Auto' }] });
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    const result = await client.chatWithTools({
      systemPrompt: 'Eres MiCartera',
      history: [{ role: 'model', parts: [{ text: 'Hola' }] }],
      message: '¿Cómo van mis metas?',
      tools,
      executeTool,
    });

    expect(executeTool).toHaveBeenCalledWith('get_goals', { status: 'active' });
    expect(result).toMatchObject({
      text: 'Tienes 2 metas activas.',
      tokensIn: 250,
      tokensOut: 30,
      model: 'anthropic/claude-haiku-5.5',
      toolCalls: [{ name: 'get_goals', input: { status: 'active' } }],
    });

    const secondBody = lastRequestBody();
    expect(secondBody.messages[0]).toEqual({ role: 'system', content: 'Eres MiCartera' });
    expect(secondBody.messages[1]).toEqual({ role: 'assistant', content: 'Hola' });
    expect(secondBody.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'call_1' });
  });

  it('tras 5 vueltas de herramientas fuerza una respuesta de texto', async () => {
    const toolTurn = completion(null, {
      tool_calls: [{ id: 'c', type: 'function', function: { name: 'get_goals', arguments: '{}' } }],
    });
    fetchMock.mockImplementation(async () =>
      jsonResponse(lastRequestBodyOrNull()?.tool_choice === 'none' ? completion('Resumen final') : toolTurn),
    );
    const client = createFinnClient({ openRouterApiKey: 'or-key' });

    const result = await client.chatWithTools({
      systemPrompt: 's',
      history: [],
      message: 'm',
      tools,
      executeTool: async () => ({ ok: true }),
    });

    expect(result.text).toBe('Resumen final');
    expect(result.toolCalls).toHaveLength(5);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  function lastRequestBodyOrNull(): RequestBody | null {
    return fetchMock.mock.calls.length > 0 ? lastRequestBody() : null;
  }
});

describe('conversión a formato OpenRouter', () => {
  it('pasa los schemas de Gemini a JSON Schema estándar', () => {
    const [tool] = toOpenAiTools([
      {
        name: 'get_category_spending',
        description: 'Gasto',
        parameters: {
          type: 'OBJECT',
          properties: {
            type: { type: 'STRING', description: 'un parámetro llamado type' },
            period: { type: 'STRING', format: 'enum', enum: ['current_month', 'last_month'] },
            limit: { type: 'NUMBER' },
          },
          required: ['period'],
        },
      },
    ] as never);

    expect(tool).toEqual({
      type: 'function',
      function: {
        name: 'get_category_spending',
        description: 'Gasto',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', description: 'un parámetro llamado type' },
            period: { type: 'string', enum: ['current_month', 'last_month'] },
            limit: { type: 'number' },
          },
          required: ['period'],
        },
      },
    });
  });

  it('herramientas sin parámetros reciben un objeto vacío', () => {
    const [tool] = toOpenAiTools([{ name: 'get_net_worth', description: 'Patrimonio' }] as never);
    expect(tool!.function.parameters).toEqual({ type: 'object', properties: {} });
  });

  it('mapea el mime del audio al formato de OpenRouter', () => {
    expect(audioFormatFromMime('audio/mp3')).toBe('mp3');
    expect(audioFormatFromMime('audio/mpeg')).toBe('mp3');
    expect(audioFormatFromMime('audio/wav')).toBe('wav');
    expect(audioFormatFromMime('audio/mp4')).toBe('m4a');
    expect(audioFormatFromMime('audio/ogg;codecs=opus')).toBe('ogg');
  });
});
