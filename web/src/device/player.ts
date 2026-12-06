/**
 * Le réglage du son des vidéos, gardé sur l'appareil pour toutes les vidéos suivantes.
 * Sous le préfixe `lecteur:` : il n'est ni effacé à la déconnexion (`soldes:*`) ni au démarrage d'un visiteur (`visiteur:*`).
 * Aucune fonction ne lève.
 */
import { browserStorage } from "./store.ts";

export interface SoundPrefs {
  /** Entre 0 et 1. */
  volume: number;
  muted: boolean;
}

const KEY = "lecteur:son";
/** Un son modéré tant que la personne n'a rien réglé : une vidéo ne doit jamais démarrer à fond. */
export const DEFAULT_SOUND: SoundPrefs = { volume: 0.3, muted: false };

export function readSound(storage: Storage | null = browserStorage()): SoundPrefs {
  try {
    const kept = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<SoundPrefs> | null;
    if (kept && typeof kept.volume === "number" && kept.volume >= 0 && kept.volume <= 1 && typeof kept.muted === "boolean") {
      return { volume: kept.volume, muted: kept.muted };
    }
  } catch { /* réglage illisible : le son par défaut */ }
  return DEFAULT_SOUND;
}

export function saveSound(sound: SoundPrefs, storage: Storage | null = browserStorage()): void {
  try { storage?.setItem(KEY, JSON.stringify(sound)); } catch { /* stockage plein ou refusé : le réglage ne dure que la page */ }
}
