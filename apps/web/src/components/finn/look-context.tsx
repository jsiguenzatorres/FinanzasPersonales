'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { AssistantLook } from '@/lib/assistant/look';

const Look = createContext<AssistantLook>('neutral');

export function AssistantLookProvider({ look, children }: { look: AssistantLook; children: ReactNode }) {
  return <Look.Provider value={look}>{children}</Look.Provider>;
}

export const useAssistantLook = () => useContext(Look);
