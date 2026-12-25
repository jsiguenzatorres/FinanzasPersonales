'use client';

import { createContext, useContext, type ReactNode } from 'react';

const PlusLocked = createContext(false);

export function PlusLockedProvider({ locked, children }: { locked: boolean; children: ReactNode }) {
  return <PlusLocked.Provider value={locked}>{children}</PlusLocked.Provider>;
}

/** Si los módulos Plus están cerrados para quien está usando la app. */
export const usePlusLocked = () => useContext(PlusLocked);
