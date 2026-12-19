/** Les catégories d'une semaine : chacune est une liste du catalogue, classée et filtrée par le serveur. */
import type { ListCategory, ListSort } from "../../../server/src/api.ts";

export const CATEGORIES = ["forYou", "topRated", "discounts", "news", "ending", "gifts", "owned", "all", "followed", "wishlist"] as const satisfies readonly ListCategory[];
export type Category = ListCategory;

/** « Ma liste de souhaits Steam en promo » vide : selon l'état de la liste, la raison. Une liste ancienne se lit comme une liste lue. */
export const WISHLIST_EMPTY = {
  private: "category.noWishlist.private", none: "category.noWishlist.none", ok: "category.noWishlist", stale: "category.noWishlist",
} as const;

/** Les sous-ensembles de « Tout » : chacun lit la liste de la catégorie du même nom (le filtre « Afficher »). */
export const SHOWS = ["news", "ending", "gifts", "owned", "followed", "wishlist", "discounts"] as const satisfies readonly ListCategory[];
export type Show = (typeof SHOWS)[number];
export const SORT_SLUGS = ["recommended", "discount", "price", "reviews", "remaining", "name"] as const satisfies readonly ListSort[];
