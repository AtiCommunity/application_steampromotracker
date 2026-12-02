import { useSyncExternalStore } from "react";

/** Faux quand le navigateur ne sait pas répondre : la présentation étroite s'applique alors. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.("change", listener);
      return () => list?.removeEventListener?.("change", listener);
    },
    () => window.matchMedia?.(query).matches ?? false,
  );
}
