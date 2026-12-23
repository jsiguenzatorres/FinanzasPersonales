import type { CatalogKind } from '@flowfinance/shared/schemas';

/**
 * Los catálogos que ya se pueden administrar desde Configuración y desde los formularios. Para activar otro
 * (categoría de destino, modalidad de entrega, parentesco) se agrega aquí, se crea su pantalla de Configuración
 * y se usa `CatalogSelect` en su formulario.
 */
export type ManagedKind = Extract<CatalogKind, 'bank' | 'income_type'>;

export interface CatalogUi {
  /** Pantalla de administración. */
  path: string;
  title: string;
  description: string;
  /** «banco», «tipo de ingreso»: para los textos de los botones y mensajes. */
  singular: string;
  /** Rutas que muestran el catálogo y hay que refrescar cuando cambia. */
  revalidate: string[];
}

export const CATALOG_UI: Record<ManagedKind, CatalogUi> = {
  bank: {
    path: '/app/configuracion/bancos',
    title: 'Bancos',
    description: 'Los bancos que eliges en tus cuentas y tarjetas.',
    singular: 'banco',
    revalidate: ['/app/cuentas', '/app/tarjetas'],
  },
  income_type: {
    path: '/app/configuracion/tipos-de-ingreso',
    title: 'Tipos de ingreso',
    description: 'Cómo clasificas lo que cobras: laboral, freelance, renta y los que agregues.',
    singular: 'tipo de ingreso',
    revalidate: ['/app/ingresos'],
  },
};

export function isManagedKind(kind: string): kind is ManagedKind {
  return kind === 'bank' || kind === 'income_type';
}
