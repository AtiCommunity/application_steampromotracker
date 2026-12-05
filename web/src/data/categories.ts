/** Les catégories d'une semaine : chacune est une liste du catalogue, classée et filtrée par le serveur. */
import type { ListCategory } from "../../../server/src/api.ts";

export const CATEGORIES = ["forYou", "topRated", "discounts", "news", "gifts", "all", "followed", "wishlist"] as const satisfies readonly ListCategory[];
export type Category = ListCategory;

/** « Ma liste de souhaits Steam en promo » vide : selon l'état de la liste, la raison. Une liste ancienne se lit comme une liste lue. */
export const WISHLIST_EMPTY = {
  private: "category.noWishlist.private", none: "category.noWishlist.none", ok: "category.noWishlist", stale: "category.noWishlist",
} as const;
