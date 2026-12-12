import type { Country } from "../api.ts";
import { STORES, storeOfCountry, type StoreLanguage } from "./stores.ts";

/**
 * Magasins proposés, avec la langue des textes demandés à Steam (voir `stores.ts`) : le français pour la France,
 * l'anglais ailleurs. Le catalogue de chacun est collecté chaque jour, qu'un compte l'utilise ou non
 * (le visiteur peut choisir n'importe lequel).
 */
export const COUNTRIES: Record<Country, StoreLanguage> = Object.fromEntries(
  Object.entries(STORES).map(([country, store]) => [country, store.language])) as Record<Country, StoreLanguage>;
export type { Country };

/**
 * Le catalogue contient toutes les promos, de -1 % à -100 % : la remise minimale d'un compte est un filtre
 * d'affichage, pas un critère de collecte.
 */
export const COLLECT_MIN_DISCOUNT = 1;

export const ALL_COUNTRIES = Object.keys(COUNTRIES) as Country[];

/** Le magasin géré qui correspond à un code pays ISO (celui d'une IP ou d'un profil Steam), ou `null`. */
export function managedCountry(iso: string | null | undefined): Country | null {
  return storeOfCountry(iso);
}

/**
 * Pays collectés : par défaut tous. `COLLECT_COUNTRIES` (codes séparés par des virgules) permet de réduire la liste
 * sans toucher au code si Steam limite trop ; un code inconnu est ignoré.
 */
export function collectedCountries(raw: string | undefined): Country[] {
  const wanted = (raw ?? "").split(",").map((c) => (ALL_COUNTRIES as string[]).includes(c.trim().toUpperCase()) ? (c.trim().toUpperCase() as Country) : null).filter((c): c is Country => c !== null);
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
