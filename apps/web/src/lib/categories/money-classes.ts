/** Tipo de gasto de una categoría (`categories.money_class`) con el texto que ve el usuario. */
export const MONEY_CLASSES = [
  { value: 'need', label: 'Necesidad' },
  { value: 'want', label: 'Deseo' },
  { value: 'savings_debt', label: 'Ahorro o deuda' },
] as const;

export const MONEY_CLASS_LABELS: Record<string, string> = Object.fromEntries(
  MONEY_CLASSES.map((m) => [m.value, m.label]),
);
