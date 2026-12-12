/**
 * Les réglages d'un visiteur sans compte : pays, langue et bandeau de connexion fermé.
 * Sous le préfixe `visiteur:`, pas `soldes:` : l'appareil est vidé de `soldes:*` à chaque démarrage sans session.
 * Aucune fonction ne lève.
 */
import type { Country, Locale } from "../../../server/src/api.ts";

export interface VisitorSettings {
  country: Country;
  locale: Locale;
}

export interface VisitorPrefs {
  /** Les réglages gardés, à défaut ceux que déduit la langue du navigateur (français : FR, sinon US). */
  read(navigatorLanguage: string): VisitorSettings;
  save(settings: VisitorSettings): void;
  /** Le visiteur a déjà choisi son pays ou sa langue : on ne le remplace plus par le pays déduit de son IP. */
  hasSaved(): boolean;
  bannerClosed(): boolean;
  closeBanner(): void;
  openBanner(): void;
}

const SETTINGS = "visiteur:reglages";
const BANNER = "visiteur:bandeau";
/** Le bandeau fermé revient au bout de ce délai si le visiteur ne s'est pas connecté. */
export const BANNER_RETURN_MS = 7 * 86_400_000;
const COUNTRIES: readonly Country[] = ["FR", "US", "GB", "CA", "AU", "CH", "PL", "BR", "JP"];

export function createVisitorPrefs(storage: Storage | null, now: () => Date): VisitorPrefs {
  // Si l'écriture échoue, la fermeture reste connue tant que la page est ouverte.
  let closedAt: number | null = null;
  const attempt = <T>(work: (s: Storage) => T): T | null => {
    if (!storage) return null;
    try { return work(storage); } catch { return null; }
  };
  return {
    read(navigatorLanguage) {
      const kept = attempt((s) => JSON.parse(s.getItem(SETTINGS) ?? "null") as Partial<VisitorSettings> | null);
      if (kept && COUNTRIES.includes(kept.country as Country) && (kept.locale === "fr" || kept.locale === "en")) {
        return { country: kept.country as Country, locale: kept.locale };
      }
      return /^fr\b/i.test(navigatorLanguage) ? { country: "FR", locale: "fr" } : { country: "US", locale: "en" };
    },
    hasSaved() {
      const kept = attempt((s) => JSON.parse(s.getItem(SETTINGS) ?? "null") as Partial<VisitorSettings> | null);
      return !!kept && COUNTRIES.includes(kept.country as Country) && (kept.locale === "fr" || kept.locale === "en");
    },
    save(settings) { attempt((s) => { s.setItem(SETTINGS, JSON.stringify(settings)); }); },
    bannerClosed() {
      const raw = attempt((s) => s.getItem(BANNER));
      const stored = raw === null ? null : Number(raw);
      const at = closedAt ?? (stored !== null && Number.isFinite(stored) ? stored : null);
      return at !== null && now().getTime() - at <= BANNER_RETURN_MS;
    },
    closeBanner() {
      closedAt = now().getTime();
      attempt((s) => { s.setItem(BANNER, String(closedAt)); });
    },
    openBanner() {
      closedAt = null;
      attempt((s) => { s.removeItem(BANNER); });
    },
  };
}
