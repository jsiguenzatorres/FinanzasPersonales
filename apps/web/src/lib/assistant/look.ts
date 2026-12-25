/** Cómo se ve MiCartera. Lo elige cada quien en Perfil y se guarda en los datos de su cuenta (`gender`). */
export type AssistantLook = 'female' | 'male' | 'neutral';

export const ASSISTANT_LOOKS: { value: AssistantLook; label: string }[] = [
  { value: 'female', label: 'Mujer' },
  { value: 'male', label: 'Hombre' },
  { value: 'neutral', label: 'Prefiero no decirlo' },
];

export function lookFrom(gender: unknown): AssistantLook {
  return gender === 'female' || gender === 'male' ? gender : 'neutral';
}
