import { createContext, useContext } from "react";

/** Ce que la fiche ouverte doit savoir du flux : le nombre de collectes signalées et où lire le jeu. */
export interface LiveInfo {
  signal: number;
  /** Compte connecté : la semaine affichée. */
  weekStart: string | null;
  /** Visiteur : pays et langue choisis. */
  visitor?: { country: string; locale: string; week: string | null };
}
export const LiveContext = createContext<LiveInfo | null>(null);
export const useLiveInfo = (): LiveInfo | null => useContext(LiveContext);
