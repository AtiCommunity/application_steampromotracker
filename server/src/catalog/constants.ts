import type { Country } from "../api.ts";

/** Pays vérifiés pendant l'essai, avec la langue des textes demandés à Steam. */
export const COUNTRIES = { FR: "french", US: "english" } as const satisfies Record<Country, string>;
export type { Country };

/**
 * Le catalogue part toujours de la remise la plus basse de l'application : la remise minimale
 * d'un compte est un filtre d'affichage, pas un critère de collecte.
 */
export const COLLECT_MIN_DISCOUNT = 50;
