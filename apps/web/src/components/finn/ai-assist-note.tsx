import type { ReactNode } from 'react';

/** Aviso junto a los botones que gastan del cupo de IA. */
export function AiAssistNote({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}
