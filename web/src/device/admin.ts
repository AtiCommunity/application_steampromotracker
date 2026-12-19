/**
 * Réglages de la page des statistiques, gardés sur l'appareil (période, rubrique ouverte).
 * Sous le préfixe `admin:` : ils ne sont effacés ni à la déconnexion (`soldes:*`) ni au démarrage d'un visiteur (`visiteur:*`).
 * Aucune fonction ne lève.
 */
import { browserStorage } from "./store.ts";

export interface AdminPrefs { days: string; tab: string }

const KEY = "admin:reglages";
export const DEFAULT_ADMIN: AdminPrefs = { days: "30", tab: "overview" };

export function readAdminPrefs(tabs: readonly string[], periods: readonly string[], storage: Storage | null = browserStorage()): AdminPrefs {
  try {
    const kept = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<AdminPrefs> | null;
    return {
      days: periods.includes(kept?.days ?? "") ? kept!.days! : DEFAULT_ADMIN.days,
      tab: tabs.includes(kept?.tab ?? "") ? kept!.tab! : DEFAULT_ADMIN.tab,
    };
  } catch { return DEFAULT_ADMIN; }
}

export function saveAdminPrefs(prefs: AdminPrefs, storage: Storage | null = browserStorage()): void {
  try { storage?.setItem(KEY, JSON.stringify(prefs)); } catch { /* stockage plein ou refusé : le réglage ne dure que la page */ }
}
