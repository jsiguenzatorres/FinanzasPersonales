import { Type, type FunctionDeclaration } from '@google/genai';

/**
 * Tools de LECTURA que MiCartera puede invocar (function calling).
 * La implementación real vive en la app (apps/web/src/lib/finn/tools.ts)
 * porque necesita el cliente Supabase autenticado — aquí solo van los
 * schemas que Gemini necesita para decidir cuándo y cómo invocarlas.
 *
 * Spec: docs/modules/mod-08-finn.md §5 — MVP usa 5 de las 12 tools listadas
 * (las que ya tienen datos reales: cuentas, presupuesto, transacciones,
 * patrimonio). El resto se agrega conforme existan los módulos que las
 * alimentan (metas, préstamos familiares, etc. — Fase 2).
 */
export const FINN_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_account_balances',
    description: 'Obtiene el saldo de todas las cuentas activas del usuario (no incluye tarjetas de crédito).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_category_spending',
    description: 'Obtiene el gasto acumulado en una categoría de presupuesto para un periodo dado.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category_name: {
          type: Type.STRING,
          description: 'Nombre del grupo de categoría, ej. "Alimentación", "Transporte"',
        },
        period: {
          type: Type.STRING,
          format: 'enum',
          enum: ['current_month', 'last_month', 'last_30_days'],
        },
      },
      required: ['category_name', 'period'],
    },
  },
  {
    name: 'get_budget_status',
    description: 'Obtiene el estado del presupuesto activo del usuario para el mes actual: % ejecutado, categorías en rojo/amarillo.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_recent_transactions',
    description: 'Obtiene las transacciones (gastos e ingresos) más recientes del usuario.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.NUMBER,
          description: 'Cantidad máxima de resultados, por defecto 10, máximo 30',
        },
      },
    },
  },
  {
    name: 'get_net_worth',
    description: 'Obtiene el patrimonio neto actual del usuario (activos menos pasivos) con su desglose.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_family_loans',
    description:
      'Obtiene los préstamos familiares del usuario (dinero prestado a familia/amigos, sin interés): quién debe, cuánto, desde cuándo, y si está vencido.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['active', 'paid', 'written_off', 'all'],
          description: 'Filtro de estado, por defecto "active"',
        },
      },
    },
  },
  {
    name: 'get_goals',
    description:
      'Obtiene las metas de ahorro del usuario: nombre, tipo, cuánto lleva ahorrado vs. el objetivo, fecha límite y % de aporte automático desde ingresos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['active', 'paused', 'completed', 'abandoned', 'all'],
          description: 'Filtro de estado, por defecto "active"',
        },
      },
    },
  },
  {
    name: 'get_subscriptions',
    description:
      'Obtiene las suscripciones recurrentes del usuario (Netflix, gimnasio, software, etc.): cuánto paga, cada cuándo, cuándo se renueva, y el total mensual aproximado.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        active_only: {
          type: Type.BOOLEAN,
          description: 'Si true (por defecto), solo suscripciones activas',
        },
      },
    },
  },
  {
    name: 'get_investments',
    description:
      'Obtiene el portafolio de inversiones del usuario (acciones, ETFs, cripto, etc.): valor actual, cuánto invirtió, y ganancia o pérdida no realizada por posición y en total.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_loan_portfolio',
    description:
      'Obtiene los préstamos CON interés que el usuario ha dado (sección «Préstamos con interés», distinto de Préstamos Familiares que no cobran interés): a quién, cuánto le deben, tasa, cuotas pagadas vs. pendientes, y si tiene cuotas vencidas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['active', 'paid', 'defaulted', 'restructured', 'written_off', 'all'],
          description: 'Filtro de estado, por defecto "active"',
        },
      },
    },
  },
  {
    name: 'get_debts',
    description:
      'Obtiene las deudas del usuario (préstamos personales, hipoteca, auto, estudiantil — NO tarjetas de crédito, esas van con get_account_balances/tarjetas): saldo, tasa, próximo pago, y la estrategia de pago (bola de nieve o avalancha) si ya la confirmó. Cada una separa own_balance (deuda propia) de family_balance (adquirida para familiares o amigos que todavía se la deben al usuario, con el detalle en for_people); los totales también vienen separados.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['active', 'paid', 'defaulted', 'restructured', 'written_off', 'all'],
          description: 'Filtro de estado, por defecto "active"',
        },
      },
    },
  },
  {
    name: 'get_trips',
    description:
      'Obtiene los viajes planeados del usuario (WanderFinance): destino, fechas, presupuesto vs. gastado, y el clima estimado si ya se consultó.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['planning', 'active', 'completed', 'cancelled', 'all'],
          description: 'Filtro de estado, por defecto incluye planning y active',
        },
      },
    },
  },
];
