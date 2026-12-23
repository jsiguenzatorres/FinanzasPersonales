import { z } from 'zod';

const INCOME_BEHAVIORS = [
  'salary',
  'freelance',
  'rental',
  'investment_yield',
  'loan_payment',
  'business',
  'eventual',
  'other',
] as const;

export type IncomeBehavior = (typeof INCOME_BEHAVIORS)[number];

/** Cómo se describe cada valor interno al modelo, para que ubique los tipos propios del usuario. */
const BEHAVIOR_HINTS: Record<IncomeBehavior, string> = {
  salary: 'nómina/sueldo de empresa',
  freelance: 'proyecto/cliente como independiente',
  rental: 'renta de inmueble',
  investment_yield: 'dividendos, intereses, cupones, cripto',
  loan_payment: 'alguien me pagó un préstamo que le di',
  business: 'ganancia de mi negocio propio',
  eventual: 'venta de activo, premio, herencia, reembolso (no recurrente)',
  other: 'ninguno de los anteriores',
};

/** Clasificación con los 8 tipos internos fijos (sin catálogo del usuario). */
export const incomeClassificationSchema = z.object({
  type: z.enum(INCOME_BEHAVIORS),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().max(200),
});

export type IncomeClassification = z.infer<typeof incomeClassificationSchema>;

/** Clasificación contra los tipos de ingreso del usuario: responde con el nombre exacto de uno de ellos. */
export const userIncomeClassificationSchema = z.object({
  type_name: z.string(),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().max(200),
});

export type UserIncomeClassification = z.infer<typeof userIncomeClassificationSchema>;

/** Un tipo del catálogo del usuario (los suyos y los predefinidos, ya sin los ocultos). */
export interface UserIncomeType {
  id: string;
  label: string;
  behavior: IncomeBehavior;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Busca, entre los tipos del usuario, el que el modelo nombró (sin distinguir mayúsculas, acentos ni espacios de
 * más). Devuelve null si el nombre no está en la lista, para que quien llama deje el tipo sin sugerir en vez de
 * inventar uno.
 */
export function resolveUserIncomeType(
  name: string,
  types: UserIncomeType[],
): UserIncomeType | null {
  const wanted = normalize(name);
  if (!wanted) return null;
  return types.find((t) => normalize(t.label) === wanted) ?? null;
}

/**
 * Prompt para Gemini 2.5 Flash-Lite — clasificación de ingresos.
 * Spec: docs/modules/mod-00-ingresos.md §7
 *
 * Con `user_types` (el catálogo editable del usuario) elige entre SUS tipos —los predefinidos y los que agregó— y
 * responde con el nombre exacto; sin él, usa los 8 tipos internos fijos.
 */
export function buildClassifyIncomePrompt(input: {
  source_name: string;
  notes?: string;
  amount: number;
  currency: string;
  user_types?: { label: string; behavior: IncomeBehavior }[];
}): string {
  const details = `Descripción del ingreso: "${input.source_name}"
Notas adicionales: "${input.notes ?? ''}"
Monto: ${input.amount} ${input.currency}`;

  if (input.user_types && input.user_types.length > 0) {
    return `Eres un clasificador de ingresos personales para usuarios en El Salvador.

Elige EXACTAMENTE uno de los tipos de ingreso de esta lista (responde con el nombre EXACTO tal como aparece,
sin agregar ni quitar texto). Entre paréntesis va a qué se parece cada uno:
${input.user_types.map((t) => `- ${t.label} (${BEHAVIOR_HINTS[t.behavior]})`).join('\n')}

${details}

Responde SOLO con JSON válido:
{"type_name": "<nombre exacto de la lista>", "confidence": <0.0-1.0>, "reasoning": "<una frase breve>"}`;
  }

  return `Eres un clasificador de ingresos personales para usuarios en El Salvador.

Clasifica el siguiente ingreso en EXACTAMENTE uno de estos tipos:
${INCOME_BEHAVIORS.map((b) => `- ${b}: ${BEHAVIOR_HINTS[b]}`).join('\n')}

${details}

Responde SOLO con JSON válido:
{"type": "<tipo>", "confidence": <0.0-1.0>, "reasoning": "<una frase breve>"}`;
}
