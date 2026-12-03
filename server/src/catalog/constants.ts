import type { Country } from "../api.ts";

/**
 * Pays proposés, avec la langue des textes demandés à Steam : le français pour la France, l'anglais ailleurs.
 * Chaque pays a sa devise et son relevé du catalogue, fait seulement s'il a un compte actif.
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
