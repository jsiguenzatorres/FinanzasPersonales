import { beforeEach, describe, expect, it, vi } from 'vitest';

const isAiConfigured = vi.fn();
const classifyJson = vi.fn();
vi.mock('@/lib/finn/ai-client', () => ({
  AI_NOT_CONFIGURED_MESSAGE: 'MiCartera no está configurado.',
  isAiConfigured: () => isAiConfigured(),
  getFinnClient: () => ({ classifyJson }),
}));

const aiPermissionError = vi.fn();
vi.mock('@/lib/finn/permission', () => ({ aiPermissionError: () => aiPermissionError() }));

const takeAssist = vi.fn();
const returnUse = vi.fn();
vi.mock('@/lib/plans/usage', () => ({
  takeAssist: () => takeAssist(),
  returnUse: (id: string) => returnUse(id),
}));

const fetchOptions = vi.fn();
vi.mock('@/lib/catalogs/queries', () => ({
  fetchCatalogOptions: (...args: unknown[]) => fetchOptions(...args),
}));

const getUser = vi.fn();
const mockSupabase = { auth: { getUser } };
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

const { classifyIncomeType } = await import('./classify');

const LABORAL = '11111111-1111-4111-8111-111111111111';
const COMISIONES = '22222222-2222-4222-8222-222222222222';
const input = { source_name: 'Pago de Empresa Ejemplo', amount: 850, currency: 'USD' };

beforeEach(() => {
  vi.clearAllMocks();
  isAiConfigured.mockReturnValue(true);
  aiPermissionError.mockResolvedValue(null);
  takeAssist.mockResolvedValue({ ok: true, useId: 'uso-1' });
  getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  fetchOptions.mockResolvedValue([
    { id: LABORAL, label: 'Ingreso laboral', behavior: 'salary', archived: false },
    { id: COMISIONES, label: 'Comisiones', behavior: 'business', archived: false },
  ]);
  classifyJson.mockResolvedValue({
    type_name: 'Ingreso laboral',
    confidence: 0.93,
    reasoning: 'Parece una nómina',
  });
});

describe('classifyIncomeType', () => {
  it('con la IA apagada no le envía nada al modelo', async () => {
    aiPermissionError.mockResolvedValue('apagada');
    expect(await classifyIncomeType(input)).toEqual({ ok: false, error: 'apagada' });
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('sin cupo de ayudas no llama al modelo', async () => {
    takeAssist.mockResolvedValue({ ok: false, error: 'sin cupo' });
    expect(await classifyIncomeType(input)).toEqual({ ok: false, error: 'sin cupo' });
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('si el modelo no responde, devuelve la ayuda', async () => {
    classifyJson.mockRejectedValue(new Error('caído'));
    await classifyIncomeType(input);
    expect(returnUse).toHaveBeenCalledWith('uso-1');
  });

  it('sugiere el tipo del catálogo del usuario con su valor interno, confianza y razón', async () => {
    const result = await classifyIncomeType(input);
    expect(result).toEqual({
      ok: true,
      suggestion: {
        income_type_id: LABORAL,
        label: 'Ingreso laboral',
        behavior: 'salary',
        confidence: 0.93,
        reasoning: 'Parece una nómina',
      },
    });
  });

  it('le ofrece al modelo SOLO los tipos activos del usuario, también los propios', async () => {
    await classifyIncomeType({ ...input, notes: 'quincena' });
    expect(fetchOptions).toHaveBeenCalledWith(mockSupabase, 'income_type');
    const prompt = classifyJson.mock.calls[0]![0] as string;
    expect(prompt).toContain('- Ingreso laboral (nómina/sueldo de empresa)');
    expect(prompt).toContain('- Comisiones (ganancia de mi negocio propio)');
    expect(prompt).toContain('Pago de Empresa Ejemplo');
    expect(prompt).toContain('quincena');
  });

  it('reconoce el nombre aunque el modelo cambie mayúsculas, acentos o espacios', async () => {
    classifyJson.mockResolvedValue({ type_name: '  COMISIÓNES ', confidence: 0.8, reasoning: 'x' });
    const result = await classifyIncomeType(input);
    expect(result.ok && result.suggestion.income_type_id).toBe(COMISIONES);
  });

  it('si el modelo nombra algo que no está en la lista, no sugiere nada', async () => {
    classifyJson.mockResolvedValue({
      type_name: 'Renta de inmuebles',
      confidence: 0.9,
      reasoning: 'x',
    });
    const result = await classifyIncomeType(input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('Elígelo tú');
  });

  it('si el modelo no responde con el formato pedido, no sugiere nada', async () => {
    classifyJson.mockResolvedValue({ type: 'salary' });
    expect((await classifyIncomeType(input)).ok).toBe(false);
  });

  it('si el modelo falla, avisa en lugar de romper el formulario', async () => {
    classifyJson.mockRejectedValue(new Error('sin servicio'));
    const result = await classifyIncomeType(input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('MiCartera no respondió');
  });

  it('sin proveedor de IA configurado avisa y no consulta nada', async () => {
    isAiConfigured.mockReturnValue(false);
    const result = await classifyIncomeType(input);
    expect(result).toEqual({ ok: false, error: 'MiCartera no está configurado.' });
    expect(fetchOptions).not.toHaveBeenCalled();
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('sin fuente no llama al modelo', async () => {
    const result = await classifyIncomeType({ ...input, source_name: '  ' });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toBe('Escribe la fuente del ingreso');
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('sin sesión no llama al modelo', async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect((await classifyIncomeType(input)).ok).toBe(false);
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('si el usuario no tiene tipos disponibles no llama al modelo', async () => {
    fetchOptions.mockResolvedValue([]);
    const result = await classifyIncomeType(input);
    expect(!result.ok && result.error).toContain('No tienes tipos de ingreso');
    expect(classifyJson).not.toHaveBeenCalled();
  });

  it('ignora un tipo cuyo valor interno no es de ingresos (no puede entrar al prompt)', async () => {
    fetchOptions.mockResolvedValue([
      { id: LABORAL, label: 'Ingreso laboral', behavior: 'salary', archived: false },
      { id: COMISIONES, label: 'Raro', behavior: 'cash', archived: false },
    ]);
    await classifyIncomeType(input);
    const prompt = classifyJson.mock.calls[0]![0] as string;
    expect(prompt).toContain('Ingreso laboral');
    expect(prompt).not.toContain('Raro');
  });
});
