/**
 * Les magasins Steam collectés : un par grille de prix (devise), pas un par pays. Plusieurs pays partagent la leur
 * (la zone euro, par exemple) : ils lisent le magasin représentant. Types seuls pour le web : voir `web/src/stores.ts`,
 * qui garde la même liste (un essai vérifie qu'elles concordent).
 *
 * À vérifier avec le relevé du catalogue (`docs/essai-steam.md`) : que Steam rende bien une grille de prix par magasin.
 * Un magasin qui ne rend rien échoue seul, sans gêner les autres.
 */
import type { Country } from "../api.ts";

export type StoreLanguage = "french" | "english";
export interface Store { currency: string; language: StoreLanguage }

/** Langue des textes demandés à Steam : le français pour la France, l'anglais ailleurs (les noms par langue viennent à part). */
export const STORES: Record<Country, Store> = {
  FR: { currency: "EUR", language: "french" },
  US: { currency: "USD", language: "english" },
  GB: { currency: "GBP", language: "english" },
  CA: { currency: "CAD", language: "english" },
  AU: { currency: "AUD", language: "english" },
  CH: { currency: "CHF", language: "english" },
  PL: { currency: "PLN", language: "english" },
  BR: { currency: "BRL", language: "english" },
  JP: { currency: "JPY", language: "english" },
  DE: { currency: "EUR", language: "english" },
  NO: { currency: "NOK", language: "english" },
  ID: { currency: "IDR", language: "english" },
  MY: { currency: "MYR", language: "english" },
  PH: { currency: "PHP", language: "english" },
  SG: { currency: "SGD", language: "english" },
  TH: { currency: "THB", language: "english" },
  VN: { currency: "VND", language: "english" },
  KR: { currency: "KRW", language: "english" },
  TR: { currency: "TRY", language: "english" },
  UA: { currency: "UAH", language: "english" },
  MX: { currency: "MXN", language: "english" },
  NZ: { currency: "NZD", language: "english" },
  CN: { currency: "CNY", language: "english" },
  IN: { currency: "INR", language: "english" },
  CL: { currency: "CLP", language: "english" },
  PE: { currency: "PEN", language: "english" },
  CO: { currency: "COP", language: "english" },
  ZA: { currency: "ZAR", language: "english" },
  HK: { currency: "HKD", language: "english" },
  TW: { currency: "TWD", language: "english" },
  SA: { currency: "SAR", language: "english" },
  AE: { currency: "AED", language: "english" },
  IL: { currency: "ILS", language: "english" },
  KZ: { currency: "KZT", language: "english" },
  KW: { currency: "KWD", language: "english" },
  QA: { currency: "QAR", language: "english" },
  CR: { currency: "CRC", language: "english" },
  UY: { currency: "UYU", language: "english" },
  RU: { currency: "RUB", language: "english" },
};

/** Pays → magasin de sa grille de prix, quand ce n'est pas lui-même. */
const SHARES: Readonly<Partial<Record<Country, readonly string[]>>> = {
  // Zone euro, hors France.
  DE: ["AT", "BE", "CY", "EE", "FI", "GR", "HR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES", "MC", "AD", "SM", "VA", "ME", "XK"],
  CH: ["LI"],
  GB: ["IM", "JE", "GG"],
};

const STORE_OF = new Map<string, Country>();
for (const store of Object.keys(STORES)) STORE_OF.set(store, store as Country);
for (const [store, countries] of Object.entries(SHARES)) for (const c of countries) if (!STORE_OF.has(c)) STORE_OF.set(c, store as Country);

/** Le magasin d'un code pays ISO (celui d'une IP ou d'un profil Steam), ou `null` s'il n'a pas de grille propre. */
export function storeOfCountry(iso: string | null | undefined): Country | null {
  return STORE_OF.get((iso ?? "").trim().toUpperCase()) ?? null;
}
