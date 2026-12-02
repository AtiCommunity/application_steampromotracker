/** Les catégories d'une semaine : chacune est une liste du catalogue, classée et filtrée par le serveur. */
import type { ListCategory } from "../../../server/src/api.ts";

export const CATEGORIES = ["forYou", "topRated", "discounts", "news", "gifts", "all", "followed", "wishlist"] as const satisfies readonly ListCategory[];
export type Category = ListCategory;
