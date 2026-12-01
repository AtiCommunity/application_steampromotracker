/** Règles de classement partagées avec l'application : fonctions pures, sans aucun import. */

/** Nombre de jeux retenus à chaque collecte par « Mieux notés » et « Grosses remises ». */
export const CATEGORY_LIMIT = 30;

const DISCOUNT_MIN_REVIEWS = 50;
const DISCOUNT_MIN_PERCENT = 70;
const Z = 1.96;

export interface Ranked {
  appid: number;
  discountPct: number;
  reviewPercent: number | null;
  reviewCount: number;
}

/** Borne basse de Wilson : peu d'avis valent moins que beaucoup. */
export function quality(reviewPercent: number | null, n: number): number {
  if (reviewPercent === null || n <= 0) return 0;
  const p = Math.min(reviewPercent, 100) / 100;
  const z2 = Z * Z;
  return (p + z2 / (2 * n) - Z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}

const score = (g: Ranked) => quality(g.reviewPercent, g.reviewCount);

export const isRated = (g: Ranked): boolean => score(g) > 0;

/** Écarte des grosses remises les jeux presque sans avis ou mal notés. */
export const isDiscountPick = (g: Ranked): boolean =>
  g.reviewCount >= DISCOUNT_MIN_REVIEWS && g.reviewPercent !== null && g.reviewPercent >= DISCOUNT_MIN_PERCENT;

export const byRating = (a: Ranked, b: Ranked): number =>
  score(b) - score(a) || b.discountPct - a.discountPct || a.appid - b.appid;

export const byDiscount = (a: Ranked, b: Ranked): number =>
  b.discountPct - a.discountPct || score(b) - score(a) || a.appid - b.appid;
