/** Les catégories d'une semaine : chacune est une liste du catalogue, classée et filtrée par le serveur. */
import type { ListCategory } from "../../../server/src/api.ts";

export const CATEGORIES = ["forYou", "topRated", "discounts", "news", "gifts", "all"] as const satisfies readonly ListCategory[];
/** Les catégories que l'application montre ; « followed » n'a pas encore d'onglet. */
export type Category = Exclude<ListCategory, "followed">;
