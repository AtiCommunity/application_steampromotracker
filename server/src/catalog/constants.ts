import type { Country } from "../api.ts";

/**
 * Pays proposés, avec la langue des textes demandés à Steam : le français pour la France, l'anglais ailleurs.
 * Chaque pays a sa devise et son relevé du catalogue, collecté chaque jour que le pays ait un compte ou non
 * (le visiteur peut choisir n'importe lequel).
 */
export const COUNTRIES = {
  FR: "french", US: "english", GB: "english", CA: "english", AU: "english", CH: "english", PL: "english",
  BR: "english", JP: "english",
} as const satisfies Record<Country, string>;
export type { Country };

/**
 * Le catalogue contient toutes les promos, de -1 % à -100 % : la remise minimale d'un compte est un filtre
 * d'affichage, pas un critère de collecte.
 */
export const COLLECT_MIN_DISCOUNT = 1;

export const ALL_COUNTRIES = Object.keys(COUNTRIES) as Country[];

/** Le pays géré qui correspond à un code ISO (celui d'une IP ou d'un profil Steam), ou `null`. */
export function managedCountry(iso: string | null | undefined): Country | null {
  const code = (iso ?? "").trim().toUpperCase();
  return (ALL_COUNTRIES as string[]).includes(code) ? (code as Country) : null;
}

/**
 * Pays collectés : par défaut tous. `COLLECT_COUNTRIES` (codes séparés par des virgules) permet de réduire la liste
 * sans toucher au code si Steam limite trop ; un code inconnu est ignoré.
 */
export function collectedCountries(raw: string | undefined): Country[] {
  const wanted = (raw ?? "").split(",").map((c) => managedCountry(c)).filter((c): c is Country => c !== null);
  return wanted.length > 0 ? ALL_COUNTRIES.filter((c) => wanted.includes(c)) : ALL_COUNTRIES;
}

const DAY_MS = 86_400_000;
/**
 * Décalage du créneau de collecte d'un pays après 5 h (heure de Paris) : les créneaux sont répartis sur 24 h,
 * pour ne jamais collecter tous les pays d'un coup. Le premier pays garde 5 h.
 */
export function collectOffsetMs(country: Country): number {
  return Math.floor((ALL_COUNTRIES.indexOf(country) * DAY_MS) / ALL_COUNTRIES.length / 60_000) * 60_000;
}
