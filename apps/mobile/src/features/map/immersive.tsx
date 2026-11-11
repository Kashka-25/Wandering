import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Full-screen maps (build note, 9 Nov 2026): tapping the Atlas or Social map hides the header, the
 * panel and the tab bar, leaving the map and the Compass button; tapping the map again (or Back)
 * brings them back.
 */
interface ImmersiveValue {
  immersive: boolean;
  setImmersive(on: boolean): void;
}

const ImmersiveContext = createContext<ImmersiveValue>({
  immersive: false,
  setImmersive: () => undefined,
});

export function ImmersiveProvider({ children }: { children: ReactNode }) {
  const [immersive, setImmersive] = useState(false);
  const value = useMemo(() => ({ immersive, setImmersive }), [immersive]);
  return <ImmersiveContext.Provider value={value}>{children}</ImmersiveContext.Provider>;
}

export const useImmersive = () => useContext(ImmersiveContext);
