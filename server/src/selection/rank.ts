/** Choix et ordre des jeux proposés : goûts déduits du temps de jeu, puis avis. */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { byDiscount, byRating, CATEGORY_LIMIT, isDiscountPick, isRated, quality, type Ranked } from "./ranking-rules.ts";

const AFFINITY_SHARE = 0.6;

/** Poids de 0 à 1 de chaque étiquette parmi les jeux joués. */
function tagWeights(owned: readonly OwnedGame[], ownedInfos: readonly GameInfo[]): Map<number, number> {
  const minutes = new Map(owned.map((g) => [g.appid, g.playtimeMinutes]));
  const weights = new Map<number, number>();
  for (const game of ownedInfos) {
    // Le logarithme évite qu'un seul jeu très joué décide de tout.
    const played = Math.log1p(minutes.get(game.appid) ?? 0);
    for (const tag of game.tagIds) weights.set(tag, (weights.get(tag) ?? 0) + played);
  }
  const top = Math.max(0, ...weights.values());
  for (const [tag, weight] of weights) weights.set(tag, top > 0 ? weight / top : 0);
  return weights;
}

/** Jeux seuls, remise suffisante, jamais un jeu possédé : valable pour toutes les catégories. */
function eligible(catalog: readonly CatalogEntry[], owned: readonly OwnedGame[], minDiscount: number): CatalogEntry[] {
  const mine = new Set(owned.map((g) => g.appid));
  return catalog.filter((e) => e.info.isGame && e.deal.discountPct >= minDiscount && !mine.has(e.deal.appid));
}

export function selectGames(options: {
  catalog: readonly CatalogEntry[];
  owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[];
  minDiscount: number;
  limit?: number;
}): CatalogEntry[] {
  const { catalog, owned, ownedInfos, minDiscount, limit = 50 } = options;
  const weights = tagWeights(owned, ownedInfos);
  const affinity = ({ tagIds }: GameInfo) =>
    tagIds.length === 0 ? 0 : tagIds.reduce((sum, t) => sum + (weights.get(t) ?? 0), 0) / tagIds.length;
  return eligible(catalog, owned, minDiscount)
    .map((e) => ({ e, score: AFFINITY_SHARE * affinity(e.info)
      + (1 - AFFINITY_SHARE) * quality(e.info.reviewPercent, e.info.reviewCount) }))
    .sort((a, b) => b.score - a.score || b.e.deal.discountPct - a.e.deal.discountPct || a.e.deal.appid - b.e.deal.appid)
    .slice(0, limit)
    .map((scored) => scored.e);
}

/** « Mieux notés » et « Grosses remises » : choisis parmi toutes les promos, sans tenir compte des goûts. */
export function selectCategories(options: {
  catalog: readonly CatalogEntry[];
  owned: readonly OwnedGame[];
  minDiscount: number;
}): { topRated: CatalogEntry[]; topDiscount: CatalogEntry[] } {
  const games = eligible(options.catalog, options.owned, options.minDiscount).map((entry) => ({
    entry, appid: entry.deal.appid, discountPct: entry.deal.discountPct,
    reviewPercent: entry.info.reviewPercent, reviewCount: entry.info.reviewCount,
  }));
  const best = (keep: (g: Ranked) => boolean, compare: (a: Ranked, b: Ranked) => number) =>
    games.filter(keep).sort(compare).slice(0, CATEGORY_LIMIT).map((g) => g.entry);
  return { topRated: best(isRated, byRating), topDiscount: best(isDiscountPick, byDiscount) };
}
