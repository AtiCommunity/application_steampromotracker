/** Recherche, filtres et tri d'une semaine. La liste reçue n'est jamais modifiée. */
import type { Game } from "../../../server/src/api.ts";

export interface GameQuery {
  search: string;
  onlyNew: boolean;
  hideEnded: boolean;
  sort: "recommended" | "discount" | "price" | "reviews";
}

export const DEFAULT_QUERY: GameQuery = { search: "", onlyNew: false, hideEnded: false, sort: "recommended" };

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const ORDERS: Record<Exclude<GameQuery["sort"], "recommended">, (a: Game, b: Game) => number> = {
  discount: (a, b) => b.discountPct - a.discountPct,
  price: (a, b) => a.finalCents - b.finalCents,
  // Sans avis : en dernier.
  reviews: (a, b) => (b.reviewPercent ?? -1) - (a.reviewPercent ?? -1) || b.reviewCount - a.reviewCount,
};

export function viewGames(games: readonly Game[], query: GameQuery): Game[] {
  const wanted = plain(query.search.trim());
  const kept = games.filter((game) => plain(game.name).includes(wanted)
    && (!query.onlyNew || game.isNew) && (!query.hideEnded || game.endedAt === null));
  // Le tri est stable : à égalité, l'ordre conseillé du serveur reste.
  return query.sort === "recommended" ? kept : kept.sort(ORDERS[query.sort]);
}

/** Des prix de deux pays sont dans deux devises : ils ne se comparent pas. */
export const canSortByPrice = (games: readonly Game[]) => new Set(games.map((g) => g.country)).size <= 1;
