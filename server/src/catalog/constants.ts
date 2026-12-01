import type { Country } from "../api.ts";

/** Pays vérifiés pendant l'essai, avec la langue des textes demandés à Steam. */
export const COUNTRIES = { FR: "french", US: "english" } as const satisfies Record<Country, string>;
export type { Country };

/**
 * Le catalogue contient toutes les promos, de -1 % à -100 % : la remise minimale d'un compte est un filtre
 * d'affichage, pas un critère de collecte.
 */
export const COLLECT_MIN_DISCOUNT = 1;

/** Les sélections (« Pour vous », « Mieux notés », « Grosses remises ») restent réservées aux vraies remises. */
export const SELECTION_MIN_DISCOUNT = 50;
