/** Règles de classement : fonctions pures, sans aucun import. */

/** « Grosses remises » écarte les jeux presque sans avis ou mal notés. */
export const DISCOUNT_MIN_REVIEWS = 50;
export const DISCOUNT_MIN_PERCENT = 70;
const Z = 1.96;

/** Borne basse de Wilson : peu d'avis valent moins que beaucoup. */
export function quality(reviewPercent: number | null, n: number): number {
  if (reviewPercent === null || n <= 0) return 0;
  const p = Math.min(reviewPercent, 100) / 100;
  const z2 = Z * Z;
  return (p + z2 / (2 * n) - Z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}
