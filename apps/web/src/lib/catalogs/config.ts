import {
  ASSET_BEHAVIOR_LABELS,
  DELIVERY_BEHAVIOR_LABELS,
  GOAL_BEHAVIOR_LABELS,
  INCOME_BEHAVIOR_LABELS,
  LIABILITY_BEHAVIOR_LABELS,
  SPACE_KIND_BEHAVIOR_LABELS,
  TRIP_EXPENSE_BEHAVIOR_LABELS,
  type CatalogKind,
} from '@flowfinance/shared/schemas';

/**
 * Los catálogos que se pueden administrar desde Configuración y desde los formularios. Para activar uno nuevo se
 * agrega aquí, se crea su pantalla de Configuración y se usa `CatalogSelect` en su formulario; el alta valida el
 * elemento con `catalogItemCreateSchema` (en `@flowfinance/shared`).
 */
export type ManagedKind = Extract<
  CatalogKind,
  | 'bank'
  | 'income_type'
  | 'loan_category'
  | 'loan_delivery_mode'
  | 'relationship'
  | 'goal_type'
  | 'asset_type'
  | 'liability_type'
  | 'trip_expense_category'
  | 'space_kind'
  | 'trip_preference'
>;

export interface CatalogUi {
  /** Pantalla de administración. */
  path: string;
  title: string;
  description: string;
  /** «banco», «tipo de ingreso»: para los textos de los botones y mensajes. */
  singular: string;
  /** «Nombre del banco»: etiqueta del campo del nombre. */
  nameLabel: string;
  /** Ejemplo del campo del nombre (siempre un nombre genérico, nunca de una persona o entidad real). */
  placeholder: string;
  /** Explicación bajo «Agregar …» en la pantalla de administración. */
  addHint: string;
  /** Rutas que muestran el catálogo y hay que refrescar cuando cambia. */
  revalidate: string[];
  /**
   * Solo si cada elemento se apoya en un valor interno que mueve lógica o reportes (tipo de ingreso, modalidad de
   * entrega): sus nombres, el que se propone por defecto y la pregunta que se le hace al usuario.
   */
  behavior?: {
    labels: Record<string, string>;
    defaultValue: string;
    question: string;
    hint: string;
  };
}

export const CATALOG_UI: Record<ManagedKind, CatalogUi> = {
  bank: {
    path: '/app/configuracion/bancos',
    title: 'Bancos',
    description: 'Los bancos que eliges en tus cuentas y tarjetas.',
    singular: 'banco',
    nameLabel: 'Nombre del banco',
    placeholder: 'Cooperativa Ejemplo',
    addHint: 'Aparece de inmediato en tus cuentas y tarjetas.',
    revalidate: ['/app/cuentas', '/app/tarjetas'],
  },
  income_type: {
    path: '/app/configuracion/tipos-de-ingreso',
    title: 'Tipos de ingreso',
    description: 'Cómo clasificas lo que cobras: laboral, freelance, renta y los que agregues.',
    singular: 'tipo de ingreso',
    nameLabel: 'Nombre del tipo de ingreso',
    placeholder: 'Comisiones',
    addHint: 'Elige a cuál de los tipos internos se parece, para que tus reportes sigan cuadrando.',
    revalidate: ['/app/ingresos'],
    behavior: {
      labels: INCOME_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se cuenta como',
      hint: 'Para tus reportes: elige el tipo al que más se parece.',
    },
  },
  loan_category: {
    path: '/app/configuracion/categorias-de-prestamo',
    title: 'Categorías de destino',
    description:
      'Para qué se usó el dinero de un préstamo familiar: alimentos, colegiatura y las que agregues.',
    singular: 'categoría de destino',
    nameLabel: 'Nombre de la categoría',
    placeholder: 'Mascotas',
    addHint: 'Aparece de inmediato al registrar o editar un préstamo.',
    revalidate: ['/app/prestamos'],
  },
  loan_delivery_mode: {
    path: '/app/configuracion/modalidades-de-entrega',
    title: 'Modalidades de entrega',
    description:
      'Cómo le entregas el dinero a quien prestas: efectivo, transferencia, tarjeta y las que agregues.',
    singular: 'modalidad de entrega',
    nameLabel: 'Nombre de la modalidad',
    placeholder: 'Giro por remesadora',
    addHint:
      'Elige a cuál de las formas internas se parece: de eso depende si pide cuenta o tarjeta al registrar el préstamo.',
    revalidate: ['/app/prestamos'],
    behavior: {
      labels: DELIVERY_BEHAVIOR_LABELS,
      defaultValue: 'transfer',
      question: 'Funciona como',
      hint: 'Define si el préstamo sale de una cuenta o de una tarjeta, y el aviso de costo del retiro con tarjeta.',
    },
  },
  relationship: {
    path: '/app/configuracion/parentescos',
    title: 'Parentescos',
    description: 'La relación con tus contactos: esposo/a, hermano/a, amigo/a y los que agregues.',
    singular: 'parentesco',
    nameLabel: 'Nombre del parentesco',
    placeholder: 'Cuñado',
    addHint: 'Aparece de inmediato al agregar un contacto.',
    revalidate: [
      '/app/configuracion/contactos',
      '/app/prestamos',
      '/app/mi-cartera',
      '/app/deudas',
    ],
  },
  goal_type: {
    path: '/app/configuracion/tipos-de-meta',
    title: 'Tipos de meta',
    description: 'Para qué ahorras: fondo de emergencia, viaje, retiro y los que agregues.',
    singular: 'tipo de meta',
    nameLabel: 'Nombre del tipo de meta',
    placeholder: 'Comprar una moto',
    addHint: 'Aparece de inmediato al crear o editar una meta.',
    revalidate: ['/app/metas', '/app/metas/nueva'],
    behavior: {
      labels: GOAL_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se parece a',
      hint: 'Es el tipo interno al que más se parece. No cambia cómo se calcula tu meta.',
    },
  },
  asset_type: {
    path: '/app/configuracion/tipos-de-activo',
    title: 'Tipos de activo',
    description:
      'Lo que tienes y suma a tu patrimonio: bienes raíces, vehículo y los que agregues.',
    singular: 'tipo de activo',
    nameLabel: 'Nombre del tipo de activo',
    placeholder: 'Equipo de trabajo',
    addHint: 'Aparece de inmediato al agregar un activo.',
    revalidate: ['/app/patrimonio', '/app/patrimonio/activos'],
    behavior: {
      labels: ASSET_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se parece a',
      hint: 'Es el tipo interno al que más se parece. Tu patrimonio se suma igual.',
    },
  },
  liability_type: {
    path: '/app/configuracion/tipos-de-deuda',
    title: 'Tipos de deuda',
    description:
      'Cómo clasificas lo que debes (deudas y pasivos): préstamo, hipoteca y los que agregues.',
    singular: 'tipo de deuda',
    nameLabel: 'Nombre del tipo de deuda',
    placeholder: 'Préstamo a una cooperativa',
    addHint: 'Aparece de inmediato en tus deudas y pasivos.',
    revalidate: ['/app/deudas', '/app/patrimonio', '/app/patrimonio/pasivos'],
    behavior: {
      labels: LIABILITY_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se parece a',
      hint: 'Es el tipo interno al que más se parece. Tus saldos se suman igual.',
    },
  },
  trip_expense_category: {
    path: '/app/configuracion/categorias-de-viaje',
    title: 'Categorías de gasto de viaje',
    description:
      'En qué gastas durante un viaje: transporte, hospedaje, comida y las que agregues.',
    singular: 'categoría de viaje',
    nameLabel: 'Nombre de la categoría',
    placeholder: 'Propinas',
    addHint: 'Aparece de inmediato al registrar un gasto de viaje.',
    revalidate: ['/app/viajes'],
    behavior: {
      labels: TRIP_EXPENSE_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se parece a',
      hint: 'Es la categoría interna a la que más se parece. El gasto del viaje se suma igual.',
    },
  },
  space_kind: {
    path: '/app/configuracion/tipos-de-espacio',
    title: 'Tipos de espacio compartido',
    description:
      'Para qué es el espacio: pareja, familia, compañeros de cuarto y los que agregues.',
    singular: 'tipo de espacio',
    nameLabel: 'Nombre del tipo de espacio',
    placeholder: 'Grupo de viaje',
    addHint:
      'Aparece de inmediato al crear un espacio. Los miembros de tus espacios ven el nombre del tipo, nada más de esta lista.',
    revalidate: ['/app/espacios', '/app/espacios/nuevo'],
    behavior: {
      labels: SPACE_KIND_BEHAVIOR_LABELS,
      defaultValue: 'other',
      question: 'Se parece a',
      hint: 'Es el tipo interno al que más se parece. No cambia lo que pueden hacer los miembros.',
    },
  },
  trip_preference: {
    path: '/app/configuracion/preferencias-de-viaje',
    title: 'Preferencias de viaje',
    description:
      'Lo que te gusta hacer al viajar. MiCartera las lee al armar tu itinerario: playas, museos y cultura, y las que agregues.',
    singular: 'preferencia',
    nameLabel: 'Nombre de la preferencia',
    placeholder: 'Senderismo en volcanes',
    addHint:
      'Aparece de inmediato al generar un itinerario. MiCartera lee el nombre tal cual: «Senderismo en volcanes» le da mejores ideas que «Volcanes».',
    revalidate: ['/app/viajes'],
  },
};

const MANAGED: readonly string[] = Object.keys(CATALOG_UI);

export function isManagedKind(kind: string): kind is ManagedKind {
  return MANAGED.includes(kind);
}
