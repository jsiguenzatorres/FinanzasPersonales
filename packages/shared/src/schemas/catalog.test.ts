import { describe, expect, it } from 'vitest';
import {
  ASSET_BEHAVIOR_LABELS,
  CATALOG_LABEL_MAX_LENGTH,
  DELIVERY_BEHAVIOR_LABELS,
  GOAL_BEHAVIOR_LABELS,
  INCOME_BEHAVIOR_LABELS,
  LIABILITY_BEHAVIOR_LABELS,
  SPACE_KIND_BEHAVIOR_LABELS,
  TRIP_EXPENSE_BEHAVIOR_LABELS,
  catalogItemCreateSchema,
  catalogItemRenameSchema,
} from './catalog';
import { deliveryMethodSchema } from './family-loan';
import { incomeTypeSchema } from './income';
import { goalTypeSchema } from './goal';
import { assetTypeSchema, liabilityTypeSchema } from './net-worth';
import {
  LEGACY_TRIP_PREFERENCE_LABELS,
  generateItineraryInputSchema,
  tripExpenseCategorySchema,
  tripExpenseCreateSchema,
} from './trip';
import { collabKinds, createSpaceSchema } from './collab';

const ID = '11111111-1111-4111-8111-111111111111';

describe('catalogItemCreateSchema', () => {
  it('un banco solo lleva nombre, sin espacios de los bordes', () => {
    const r = catalogItemCreateSchema.safeParse({ kind: 'bank', label: '  Cooperativa Ejemplo ' });
    expect(r.success && r.data).toEqual({ kind: 'bank', label: 'Cooperativa Ejemplo' });
  });

  it('un tipo de ingreso necesita decir en qué valor interno se apoya', () => {
    expect(
      catalogItemCreateSchema.safeParse({ kind: 'income_type', label: 'Comisiones' }).success,
    ).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'income_type',
        label: 'Comisiones',
        behavior: 'inventado',
      }).success,
    ).toBe(false);
    const ok = catalogItemCreateSchema.safeParse({
      kind: 'income_type',
      label: 'Comisiones',
      behavior: 'business',
    });
    expect(ok.success && ok.data).toEqual({
      kind: 'income_type',
      label: 'Comisiones',
      behavior: 'business',
    });
  });

  it('rechaza un nombre vacío o de más de 60 caracteres, como la base de datos', () => {
    expect(catalogItemCreateSchema.safeParse({ kind: 'bank', label: '   ' }).success).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'bank',
        label: 'x'.repeat(CATALOG_LABEL_MAX_LENGTH),
      }).success,
    ).toBe(true);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'bank',
        label: 'x'.repeat(CATALOG_LABEL_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it('un parentesco solo lleva nombre', () => {
    const r = catalogItemCreateSchema.safeParse({ kind: 'relationship', label: ' Cuñado ' });
    expect(r.success && r.data).toEqual({ kind: 'relationship', label: 'Cuñado' });
  });

  it('no admite un catálogo que no existe', () => {
    expect(catalogItemCreateSchema.safeParse({ kind: 'otro', label: 'Tío' }).success).toBe(false);
  });
});

describe('catalogItemRenameSchema', () => {
  it('pide el id y el nombre nuevo', () => {
    expect(catalogItemRenameSchema.safeParse({ id: ID, label: ' Nuevo ' })).toMatchObject({
      success: true,
      data: { id: ID, label: 'Nuevo' },
    });
    expect(catalogItemRenameSchema.safeParse({ id: 'no-es-uuid', label: 'Nuevo' }).success).toBe(
      false,
    );
  });
});

describe('INCOME_BEHAVIOR_LABELS', () => {
  it('tiene un nombre para cada uno de los 8 valores internos, y solo para ellos', () => {
    expect(Object.keys(INCOME_BEHAVIOR_LABELS).sort()).toEqual(
      [...incomeTypeSchema.options].sort(),
    );
  });
});

describe('catálogos de préstamos', () => {
  it('una categoría de destino solo lleva nombre', () => {
    const r = catalogItemCreateSchema.safeParse({ kind: 'loan_category', label: ' Mascotas ' });
    expect(r.success && r.data).toEqual({ kind: 'loan_category', label: 'Mascotas' });
  });

  it('una modalidad de entrega necesita decir en qué forma interna se apoya', () => {
    expect(
      catalogItemCreateSchema.safeParse({ kind: 'loan_delivery_mode', label: 'Remesadora' })
        .success,
    ).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'loan_delivery_mode',
        label: 'Remesadora',
        behavior: 'inventado',
      }).success,
    ).toBe(false);
    const ok = catalogItemCreateSchema.safeParse({
      kind: 'loan_delivery_mode',
      label: 'Remesadora',
      behavior: 'transfer',
    });
    expect(ok.success && ok.data).toEqual({
      kind: 'loan_delivery_mode',
      label: 'Remesadora',
      behavior: 'transfer',
    });
  });

  it('DELIVERY_BEHAVIOR_LABELS tiene un nombre para cada forma interna, y solo para ellas', () => {
    expect(Object.keys(DELIVERY_BEHAVIOR_LABELS).sort()).toEqual(
      [...deliveryMethodSchema.options].sort(),
    );
  });
});

describe('catálogos de meta, activo y deuda', () => {
  it('cada uno necesita decir en qué valor interno se apoya', () => {
    for (const kind of ['goal_type', 'asset_type', 'liability_type']) {
      expect(catalogItemCreateSchema.safeParse({ kind, label: 'Propio' }).success).toBe(false);
      expect(
        catalogItemCreateSchema.safeParse({ kind, label: 'Propio', behavior: 'inventado' }).success,
      ).toBe(false);
    }
    const meta = catalogItemCreateSchema.safeParse({
      kind: 'goal_type',
      label: ' Comprar una moto ',
      behavior: 'purchase',
    });
    expect(meta.success && meta.data).toEqual({
      kind: 'goal_type',
      label: 'Comprar una moto',
      behavior: 'purchase',
    });
  });

  it('un tipo de activo no se apoya en efectivo ni en inversión (nacen de las cuentas y las inversiones)', () => {
    for (const behavior of ['cash', 'investment'])
      expect(
        catalogItemCreateSchema.safeParse({ kind: 'asset_type', label: 'X', behavior }).success,
      ).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({ kind: 'asset_type', label: 'X', behavior: 'vehicle' })
        .success,
    ).toBe(true);
  });

  it('un tipo de deuda no se apoya en la tarjeta de crédito (tiene su propio flujo)', () => {
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'liability_type',
        label: 'X',
        behavior: 'credit_card',
      }).success,
    ).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'liability_type',
        label: 'X',
        behavior: 'mortgage',
      }).success,
    ).toBe(true);
  });

  it('los nombres de los valores internos cubren los que se ofrecen y solo ellos', () => {
    expect(Object.keys(GOAL_BEHAVIOR_LABELS).sort()).toEqual([...goalTypeSchema.options].sort());
    expect(Object.keys(ASSET_BEHAVIOR_LABELS).sort()).toEqual(
      assetTypeSchema.options.filter((v) => v !== 'cash' && v !== 'investment').sort(),
    );
    expect(Object.keys(LIABILITY_BEHAVIOR_LABELS).sort()).toEqual(
      liabilityTypeSchema.options.filter((v) => v !== 'credit_card').sort(),
    );
  });
});

describe('categorías de gasto de viaje', () => {
  it('necesita decir en qué categoría interna se apoya, y solo acepta las de la base', () => {
    const kind = 'trip_expense_category';
    expect(catalogItemCreateSchema.safeParse({ kind, label: 'Propinas' }).success).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({ kind, label: 'Propinas', behavior: 'inventada' }).success,
    ).toBe(false);
    const ok = catalogItemCreateSchema.safeParse({ kind, label: ' Propinas ', behavior: 'other' });
    expect(ok.success && ok.data).toEqual({ kind, label: 'Propinas', behavior: 'other' });
  });

  it('los nombres de las categorías internas cubren las del enum y solo ellas', () => {
    expect(Object.keys(TRIP_EXPENSE_BEHAVIOR_LABELS).sort()).toEqual(
      [...tripExpenseCategorySchema.options].sort(),
    );
  });

  it('el gasto de viaje acepta la categoría del catálogo (opcional) junto al valor interno', () => {
    const base = {
      trip_id: ID,
      category: 'food',
      description: 'Cena en el centro',
      amount_local: 25,
      currency_local: 'USD',
      expense_date: '2026-12-20',
    };
    expect(tripExpenseCreateSchema.safeParse(base).success).toBe(true);
    expect(tripExpenseCreateSchema.safeParse({ ...base, category_id: ID }).success).toBe(true);
    expect(tripExpenseCreateSchema.safeParse({ ...base, category_id: 'no-es-uuid' }).success).toBe(
      false,
    );
    expect(tripExpenseCreateSchema.safeParse({ ...base, category: 'inventada' }).success).toBe(
      false,
    );
  });
});

describe('tipos de espacio compartido', () => {
  it('necesita decir en qué tipo interno se apoya, y solo acepta los de la base', () => {
    const kind = 'space_kind';
    expect(catalogItemCreateSchema.safeParse({ kind, label: 'Grupo de viaje' }).success).toBe(
      false,
    );
    expect(
      catalogItemCreateSchema.safeParse({ kind, label: 'Grupo de viaje', behavior: 'enemigos' })
        .success,
    ).toBe(false);
    const ok = catalogItemCreateSchema.safeParse({
      kind,
      label: ' Grupo de viaje ',
      behavior: 'other',
    });
    expect(ok.success && ok.data).toEqual({ kind, label: 'Grupo de viaje', behavior: 'other' });
  });

  it('los nombres de los tipos internos cubren los del enum y solo ellos', () => {
    expect(Object.keys(SPACE_KIND_BEHAVIOR_LABELS).sort()).toEqual([...collabKinds].sort());
  });

  it('el espacio acepta el tipo del catálogo (opcional) junto al valor interno', () => {
    expect(createSpaceSchema.safeParse({ name: 'Familia Pérez', kind: 'family' }).success).toBe(
      true,
    );
    expect(
      createSpaceSchema.safeParse({ name: 'Familia Pérez', kind: 'family', kind_id: ID }).success,
    ).toBe(true);
    expect(
      createSpaceSchema.safeParse({ name: 'Familia Pérez', kind: 'family', kind_id: 'no-es-uuid' })
        .success,
    ).toBe(false);
    expect(createSpaceSchema.safeParse({ name: 'Familia Pérez', kind: 'enemigos' }).success).toBe(
      false,
    );
  });
});

describe('preferencias de viaje', () => {
  it('no llevan comportamiento: basta el nombre, sin espacios de los bordes', () => {
    const ok = catalogItemCreateSchema.safeParse({
      kind: 'trip_preference',
      label: '  Senderismo en volcanes ',
    });
    expect(ok.success && ok.data).toEqual({
      kind: 'trip_preference',
      label: 'Senderismo en volcanes',
    });
  });

  it('rechaza un nombre vacío o demasiado largo', () => {
    expect(
      catalogItemCreateSchema.safeParse({ kind: 'trip_preference', label: '   ' }).success,
    ).toBe(false);
    expect(
      catalogItemCreateSchema.safeParse({
        kind: 'trip_preference',
        label: 'x'.repeat(CATALOG_LABEL_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it('el itinerario pide ids de preferencias del catálogo, al menos una', () => {
    const base = { trip_id: ID };
    expect(generateItineraryInputSchema.safeParse({ ...base, preference_ids: [ID] }).success).toBe(
      true,
    );
    expect(generateItineraryInputSchema.safeParse({ ...base, preference_ids: [] }).success).toBe(
      false,
    );
    // Los códigos de antes («playas») ya no son una entrada válida: ahora llegan ids.
    expect(
      generateItineraryInputSchema.safeParse({ ...base, preference_ids: ['playas'] }).success,
    ).toBe(false);
    expect(
      generateItineraryInputSchema.safeParse({ ...base, preference_ids: Array(21).fill(ID) })
        .success,
    ).toBe(false);
  });

  it('los 8 códigos de antes siguen reconocidos con su nombre actual', () => {
    expect(Object.keys(LEGACY_TRIP_PREFERENCE_LABELS).sort()).toEqual([
      'aventura',
      'compras',
      'gastronomia',
      'museos_cultura',
      'naturaleza',
      'playas',
      'relajacion',
      'vida_nocturna',
    ]);
    for (const label of Object.values(LEGACY_TRIP_PREFERENCE_LABELS))
      expect(label.length).toBeLessThanOrEqual(CATALOG_LABEL_MAX_LENGTH);
  });
});
