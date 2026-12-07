/** Choix et ordre des jeux proposés : goûts déduits du temps de jeu, puis avis. */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { tagRarity } from "./desires.ts";
import { quality } from "./ranking-rules.ts";

/** Part des goûts dans le score de « Pour vous » sans envie du moment ; le reste est la qualité des avis. */
const AFFINITY_SHARE = 0.9;
/** Avec des envies du moment : goûts de fond, envies, puis avis pour le reste. */
const BACKGROUND_SHARE = 0.35;
const DESIRE_SHARE = 0.5;

/**
 * Poids de 0 à 1 de chaque étiquette du catalogue : le temps joué (en logarithme, pour qu'un seul jeu très joué
 * ne décide pas de tout) multiplié par la rareté de l'étiquette dans le catalogue reçu. Une étiquette portée par
 * presque tous les jeux ne vaut rien ; les poids sont ramenés à 1 par le plus grand d'entre eux.
 */
function tagWeights(
  catalog: readonly CatalogEntry[], owned: readonly OwnedGame[], ownedInfos: readonly GameInfo[], drops: ReadonlySet<number>,
): { weights: Map<number, number>; byTaste: boolean } {
  const rarityOf = tagRarity(catalog);
  const minutes = new Map(owned.map((g) => [g.appid, g.playtimeMinutes]));
  const weights = new Map<number, number>();
  for (const game of ownedInfos) {
    const played = Math.log1p(minutes.get(game.appid) ?? 0);
    for (const tag of new Set(game.tagIds)) {
      const rarity = rarityOf(tag);
      // Une étiquette qu'aucun jeu du catalogue ne porte ne peut rien proposer, une étiquette retirée non plus.
      if (rarity === undefined || drops.has(tag)) continue;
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
  /** Les envies du moment (`desireWeights`), absentes : goûts de fond seuls. */
  desires?: ReadonlyMap<number, number>;
  /** Étiquettes que le compte a retirées : elles ne comptent dans aucun goût. */
  drops?: ReadonlySet<number>;
}): { scores: Map<number, number>; byTaste: boolean } {
  const { catalog, owned, ownedInfos, desires } = options;
  const { weights, byTaste: byBackground } = tagWeights(catalog, owned, ownedInfos, options.drops ?? new Set());
  const wished = desires && desires.size > 0 ? desires : null;
  const byTaste = byBackground || wished !== null;
  const mean = (w: ReadonlyMap<number, number>, { tagIds }: GameInfo) =>
    tagIds.length === 0 ? 0 : tagIds.reduce((sum, t) => sum + (w.get(t) ?? 0), 0) / tagIds.length;
  const mine = new Set(owned.map((g) => g.appid));
  const scores = new Map<number, number>();
  for (const e of catalog) {
    if (!e.info.isGame || mine.has(e.deal.appid)) continue;
    const rating = quality(e.info.reviewPercent, e.info.reviewCount);
    const score = wished
      ? BACKGROUND_SHARE * mean(weights, e.info) + DESIRE_SHARE * mean(wished, e.info)
        + (1 - BACKGROUND_SHARE - DESIRE_SHARE) * rating
      : byTaste ? AFFINITY_SHARE * mean(weights, e.info) + (1 - AFFINITY_SHARE) * rating : rating;
    scores.set(e.deal.appid, score);
  }
  return { scores, byTaste };
}
