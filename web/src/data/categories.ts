/** Jeux et ordre de chaque catégorie d'une semaine. Les règles de classement sont celles du serveur. */
import type { Game, WeekResponse } from "../../../server/src/api.ts";
import { byDiscount, byRating, CATEGORY_LIMIT, isDiscountPick, isRated, type Ranked }
  from "../../../server/src/selection/ranking-rules.ts";

export const CATEGORIES = ["forYou", "topRated", "discounts", "news", "gifts", "all"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Les catégories dont la liste est dans la semaine reçue ; « Tout » est lu à part, page par page. */
export type ListCategory = Exclude<Category, "all">;

const RANKINGS = {
  topRated: { marked: (g: Game) => g.topRated === true, eligible: isRated, compare: byRating },
  discounts: { marked: (g: Game) => g.topDiscount === true, eligible: isDiscountPick, compare: byDiscount },
} satisfies Record<string, { marked(g: Game): boolean; eligible(g: Ranked): boolean; compare: typeof byRating }>;

/** Vrai : la semaine n'a pas de classement enregistré, ses classements viennent des seuls jeux gardés. */
export const rankedFromKept = (week: WeekResponse): boolean => week.ranked !== true;

const endedLast = (a: Game, b: Game) => Number(a.endedAt !== null) - Number(b.endedAt !== null);

export function categoryGames(week: WeekResponse, category: ListCategory): Game[] {
  // Une copie gardée sur l'appareil avant « À offrir » n'a pas ce champ.
  if (category === "gifts") return week.gifts ?? [];
  // Une semaine gardée sur l'appareil avant les catégories n'a aucune marque.
  if (category === "forYou") return week.games.filter((g) => g.forYou !== false);
  if (category === "news") return week.games.filter((g) => g.isNew);
  const { marked, eligible, compare } = RANKINGS[category];
  const fromKept = rankedFromKept(week);
  const games = week.games.filter(fromKept ? eligible : marked)
    .sort((a, b) => endedLast(a, b) || compare(a, b));
  return fromKept ? games.slice(0, CATEGORY_LIMIT) : games;
}
