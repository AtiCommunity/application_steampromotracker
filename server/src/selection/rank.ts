/** Choix et ordre des jeux proposés : goûts déduits du temps de jeu, puis avis. */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";

const AFFINITY_SHARE = 0.6;
const Z = 1.96;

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

/** Borne basse de Wilson : peu d'avis valent moins que beaucoup. */
function quality({ reviewPercent, reviewCount: n }: GameInfo): number {
  if (reviewPercent === null || n <= 0) return 0;
  const p = Math.min(reviewPercent, 100) / 100;
  const z2 = Z * Z;
  return (p + z2 / (2 * n) - Z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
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
  const mine = new Set(owned.map((g) => g.appid));
  const affinity = ({ tagIds }: GameInfo) =>
    tagIds.length === 0 ? 0 : tagIds.reduce((sum, t) => sum + (weights.get(t) ?? 0), 0) / tagIds.length;
  return catalog
    .filter((e) => e.info.isGame && e.deal.discountPct >= minDiscount && !mine.has(e.deal.appid))
    .map((e) => ({ e, score: AFFINITY_SHARE * affinity(e.info) + (1 - AFFINITY_SHARE) * quality(e.info) }))
    .sort((a, b) => b.score - a.score || b.e.deal.discountPct - a.e.deal.discountPct || a.e.deal.appid - b.e.deal.appid)
    .slice(0, limit)
    .map((scored) => scored.e);
}
