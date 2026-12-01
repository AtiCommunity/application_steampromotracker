/** Choix et ordre des jeux proposés : goûts déduits du temps de jeu, puis avis. */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { quality } from "./ranking-rules.ts";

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

/**
 * Le score « Pour vous » de chaque jeu du catalogue que le compte ne possède pas. `byTaste` faux : rien n'a
 * permis de deviner des goûts, le score suit les avis seuls.
 */
export function scoreGames(options: {
  catalog: readonly CatalogEntry[];
  owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[];
}): { scores: Map<number, number>; byTaste: boolean } {
  const { catalog, owned, ownedInfos } = options;
  const { weights, byTaste } = tagWeights(catalog, owned, ownedInfos);
  const affinity = ({ tagIds }: GameInfo) =>
    tagIds.length === 0 ? 0 : tagIds.reduce((sum, t) => sum + (weights.get(t) ?? 0), 0) / tagIds.length;
  const mine = new Set(owned.map((g) => g.appid));
  const scores = new Map<number, number>();
  for (const e of catalog) {
    if (!e.info.isGame || mine.has(e.deal.appid)) continue;
    const rating = quality(e.info.reviewPercent, e.info.reviewCount);
    scores.set(e.deal.appid, byTaste ? AFFINITY_SHARE * affinity(e.info) + (1 - AFFINITY_SHARE) * rating : rating);
  }
  return { scores, byTaste };
}
