/** Choix et ordre des jeux proposés : goûts déduits du temps de jeu, puis avis. */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { byDiscount, byRating, CATEGORY_LIMIT, isDiscountPick, isRated, quality, type Ranked } from "./ranking-rules.ts";

/** Part des goûts dans le score de « Pour vous » ; le reste est la qualité des avis. */
const AFFINITY_SHARE = 0.9;

/**
 * Poids de 0 à 1 de chaque étiquette du catalogue : le temps joué (en logarithme, pour qu'un seul jeu très joué
 * ne décide pas de tout) multiplié par la rareté de l'étiquette dans le catalogue reçu. Une étiquette portée par
 * presque tous les jeux ne vaut rien ; les poids sont ramenés à 1 par le plus grand d'entre eux.
 */
function tagWeights(
  catalog: readonly CatalogEntry[], owned: readonly OwnedGame[], ownedInfos: readonly GameInfo[],
): { weights: Map<number, number>; byTaste: boolean } {
  const holders = new Map<number, number>();
  for (const { info } of catalog) for (const tag of new Set(info.tagIds)) holders.set(tag, (holders.get(tag) ?? 0) + 1);
  const minutes = new Map(owned.map((g) => [g.appid, g.playtimeMinutes]));
  const weights = new Map<number, number>();
  for (const game of ownedInfos) {
    const played = Math.log1p(minutes.get(game.appid) ?? 0);
    for (const tag of new Set(game.tagIds)) {
      const count = holders.get(tag);
      // Une étiquette qu'aucun jeu du catalogue ne porte ne peut rien proposer : elle ne compte pas.
      if (count === undefined) continue;
      const rarity = Math.max(0, Math.log(catalog.length / (1 + count)));
      weights.set(tag, (weights.get(tag) ?? 0) + played * rarity);
    }
  }
  const top = Math.max(0, ...weights.values());
  for (const [tag, weight] of weights) weights.set(tag, top > 0 ? weight / top : 0);
  return { weights, byTaste: top > 0 };
}

/** Jeux seuls, remise suffisante, jamais un jeu possédé : valable pour toutes les catégories. */
function eligible(catalog: readonly CatalogEntry[], owned: readonly OwnedGame[], minDiscount: number): CatalogEntry[] {
  const mine = new Set(owned.map((g) => g.appid));
  return catalog.filter((e) => e.info.isGame && e.deal.discountPct >= minDiscount && !mine.has(e.deal.appid));
}

/** `byTaste` faux : rien n'a permis de deviner des goûts, la liste suit les avis seuls. */
export function selectGames(options: {
  catalog: readonly CatalogEntry[];
  owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[];
  minDiscount: number;
  limit?: number;
}): { games: CatalogEntry[]; byTaste: boolean } {
  const { catalog, owned, ownedInfos, minDiscount, limit = 50 } = options;
  const { weights, byTaste } = tagWeights(catalog, owned, ownedInfos);
  const affinity = ({ tagIds }: GameInfo) =>
    tagIds.length === 0 ? 0 : tagIds.reduce((sum, t) => sum + (weights.get(t) ?? 0), 0) / tagIds.length;
  const score = (e: CatalogEntry) => {
    const rating = quality(e.info.reviewPercent, e.info.reviewCount);
    return byTaste ? AFFINITY_SHARE * affinity(e.info) + (1 - AFFINITY_SHARE) * rating : rating;
  };
  const games = eligible(catalog, owned, minDiscount)
    .map((e) => ({ e, score: score(e) }))
    .sort((a, b) => b.score - a.score || b.e.deal.discountPct - a.e.deal.discountPct || a.e.deal.appid - b.e.deal.appid)
    .slice(0, limit)
    .map((scored) => scored.e);
  return { games, byTaste };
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
