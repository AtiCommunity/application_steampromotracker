/** Les envies du moment : poids de 0 à 1 par étiquette, tirés de signaux récents qui s'estompent avec le temps. */
import type { CatalogEntry, GameInfo } from "../steam/models.ts";

export const DAY_MS = 86_400_000;

/** Durées après lesquelles un signal ne pèse plus que moitié. */
const FOLLOW_HALF_LIFE_DAYS = 30;
export const INTEREST_HALF_LIFE_DAYS = 14;
/** Minutes jouées en deux semaines au-delà desquelles un jeu compte à plein. */
const FULL_PLAY_MINUTES = 600;
/** Une liste de souhaits n'est pas datée : poids moyen constant. */
const WISHLIST_STRENGTH = 0.6;
/** Utilisations (décomptées dans le temps) d'une étiquette de filtre qui comptent à plein. */
const FULL_INTEREST = 3;

/** La rareté de chaque étiquette dans le catalogue : 0 si presque tous les jeux la portent. */
export function tagRarity(catalog: readonly CatalogEntry[]): (tag: number) => number | undefined {
  const holders = new Map<number, number>();
  for (const { info } of catalog) for (const tag of new Set(info.tagIds)) holders.set(tag, (holders.get(tag) ?? 0) + 1);
  return (tag) => {
    const count = holders.get(tag);
    // Une étiquette qu'aucun jeu du catalogue ne porte ne peut rien proposer.
    return count === undefined ? undefined : Math.max(0, Math.log(catalog.length / (1 + count)));
  };
}

export function decay(ageDays: number, halfLifeDays: number): number {
  return Math.pow(0.5, Math.max(0, ageDays) / halfLifeDays);
}

export interface DesireInput {
  now: Date;
  catalog: readonly CatalogEntry[];
  /** Les étiquettes des jeux cités par les signaux de jeux (joués, suivis, souhaités). */
  infos: readonly GameInfo[];
  /** Jeux joués ces deux dernières semaines (minutes). */
  recentPlay: readonly { appid: number; minutes: number }[];
  follows: readonly { appid: number; at: Date }[];
  wishlist: readonly number[];
  /** Étiquettes filtrées dans « Tout » : `weight` est le compte décompté au moment `at`. */
  interests: readonly { tagId: number; weight: number; at: Date }[];
  pins: readonly number[];
  drops: readonly number[];
}

/** Poids de 0 à 1 par étiquette ; vide quand rien ne permet de deviner une envie. Épinglée : 1 ; retirée : absente. */
export function desireWeights(input: DesireInput): Map<number, number> {
  const { now, catalog } = input;
  const rarity = tagRarity(catalog);
  const tagsOf = new Map(input.infos.map((g) => [g.appid, new Set(g.tagIds)]));
  const sums = new Map<number, number>();
  const add = (tag: number, strength: number) => {
    const rare = rarity(tag);
    if (rare === undefined || strength <= 0) return;
    sums.set(tag, (sums.get(tag) ?? 0) + strength * rare);
  };
  const addGame = (appid: number, strength: number) => {
    for (const tag of tagsOf.get(appid) ?? []) add(tag, strength);
  };
  for (const { appid, minutes } of input.recentPlay) addGame(appid, Math.min(1, Math.log1p(minutes) / Math.log1p(FULL_PLAY_MINUTES)));
  for (const { appid, at } of input.follows) addGame(appid, decay((now.getTime() - at.getTime()) / DAY_MS, FOLLOW_HALF_LIFE_DAYS));
  for (const appid of input.wishlist) addGame(appid, WISHLIST_STRENGTH);
  for (const { tagId, weight, at } of input.interests) {
    add(tagId, Math.min(1, (weight * decay((now.getTime() - at.getTime()) / DAY_MS, INTEREST_HALF_LIFE_DAYS)) / FULL_INTEREST));
  }
  for (const tag of input.drops) sums.delete(tag);
  const top = Math.max(0, ...sums.values());
  const weights = new Map<number, number>();
  if (top > 0) for (const [tag, sum] of sums) weights.set(tag, sum / top);
  for (const tag of input.pins) if (!input.drops.includes(tag)) weights.set(tag, 1);
  return weights;
}
