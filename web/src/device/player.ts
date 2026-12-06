/**
 * Le volume des vidéos, gardé sur l'appareil pour toutes les vidéos suivantes.
 * Le son démarre coupé : la personne le réactive si elle veut, et ce choix vaut jusqu'à la fermeture de la page
 * (il n'est pas gardé d'une visite à l'autre : jamais de son qui surprend).
 * Sous le préfixe `lecteur:` : le volume n'est effacé ni à la déconnexion (`soldes:*`) ni au démarrage d'un visiteur (`visiteur:*`).
 * Aucune fonction ne lève.
 */
import { browserStorage } from "./store.ts";

export interface SoundPrefs {
  /** Entre 0 et 1. */
  volume: number;
  muted: boolean;
}

const KEY = "lecteur:volume";
/** Tant que rien n'est réglé : le volume est à fond, mais le son est coupé. */
export const DEFAULT_SOUND: SoundPrefs = { volume: 1, muted: true };

/** Le son coupé ou non, depuis l'ouverture de la page. */
let muted = DEFAULT_SOUND.muted;

export function readSound(storage: Storage | null = browserStorage()): SoundPrefs {
  try {
    const kept: unknown = JSON.parse(storage?.getItem(KEY) ?? "null");
    if (typeof kept === "number" && kept >= 0 && kept <= 1) return { volume: kept, muted };
  } catch { /* réglage illisible : le volume par défaut */ }
  return { volume: DEFAULT_SOUND.volume, muted };
}

export function saveSound(sound: SoundPrefs, storage: Storage | null = browserStorage()): void {
  muted = sound.muted;
  try { storage?.setItem(KEY, JSON.stringify(sound.volume)); } catch { /* stockage plein ou refusé : le réglage ne dure que la page */ }
}

/** Pour les essais : une page toute neuve. */
export function resetSoundForTests(): void { muted = DEFAULT_SOUND.muted; }
