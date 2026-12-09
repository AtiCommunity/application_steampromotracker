/**
 * Choix et ordre des jeux proposés par « Pour vous » : chaque jeu en promo est comparé, un par un, aux jeux de
 * référence du compte (joués, aimés, souhaités), moins ceux qu'il écarte ; la réputation et la remise terminent.
 */
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { diversify } from "./diversify.ts";
import { tagRarity } from "./desires.ts";
import { quality } from "./ranking-rules.ts";
import { buildReferences, type Reference } from "./references.ts";
import { cosine, tagVector, type TagVector } from "./similarity.ts";

/** Part des envies du moment dans l'adéquation (valeur de la PR des envies, gardée) ; le reste vient des jeux de référence. */
const DESIRE_SHARE = 0.5;
/** Les trois meilleures références comptent, de moins en moins. */
const NEIGHBOUR_COEFFICIENTS = [1, 0.5, 0.25] as const;
const NEIGHBOUR_NORM = NEIGHBOUR_COEFFICIENTS.reduce((s, c) => s + c, 0);
const NEGATIVE_PENALTY = 0.5;
/** Le score = adéquation × (REPUTATION_FLOOR + REPUTATION_SHARE × réputation) + DISCOUNT_SHARE × remise. */
const REPUTATION_FLOOR = 0.6;
const REPUTATION_SHARE = 0.4;
const DISCOUNT_SHARE = 0.1;
/** En dessous, la ressemblance est trop faible pour être donnée comme raison. */
const MIN_REASON_SIMILARITY = 0.2;
const DESIRE_TAGS = 5;

export interface Reason {
  kind: "played" | "liked" | "wishlist" | "taste";
  appid: number | null;
  name: string | null;
}

export interface ScoreParts {
  neighbours: number;
  desires: number;
  negative: number;
  reputation: number;
  discount: number;
}

/**
 * Le score « Pour vous » de chaque jeu du catalogue que le compte ne possède pas. `byTaste` faux : rien n'a
 * permis de deviner des goûts, le score suit la réputation seule.
 */
export function scoreGames(options: {
  catalog: readonly CatalogEntry[];
  owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[];
  /** Les envies du moment (`desireWeights`), absentes : jeux de référence seuls. */
  desires?: ReadonlyMap<number, number>;
  /** Étiquettes que le compte a retirées : elles ne comptent dans aucune ressemblance. */
  drops?: ReadonlySet<number>;
  follows?: readonly { appid: number; name: string; at: Date }[];
  wishlist?: readonly { appid: number; name: string | null }[];
  /** Jeux masqués par le compte : des références négatives. */
  hidden?: readonly number[];
  /** Les informations des jeux suivis, souhaités et masqués, quand ce ne sont pas des jeux possédés. */
  knownInfos?: ReadonlyMap<number, GameInfo>;
  now?: Date;
}): { scores: Map<number, number>; byTaste: boolean; reasons: Map<number, Reason>; parts: Map<number, ScoreParts> } {
  const { catalog, owned, desires } = options;
  const drops = options.drops ?? new Set<number>();
  const baseRarity = tagRarity(catalog);
  const rarity = (tag: number) => (drops.has(tag) ? undefined : baseRarity(tag));
  const infos = new Map<number, GameInfo>(options.knownInfos ?? []);
  for (const g of options.ownedInfos) infos.set(g.appid, g);
  const { positives, negatives } = buildReferences({
    now: options.now ?? new Date(), owned, infos, follows: options.follows ?? [],
    wishlist: options.wishlist ?? [], hidden: options.hidden ?? [] });
  const positiveVectors = positives.map((r) => ({ ref: r, vector: tagVector(r.info, rarity) }));
  const negativeVectors = negatives.map((n) => ({ weight: n.weight, vector: tagVector(n.info, rarity) }));
  const wished = desires && desires.size > 0 ? desires : null;
  const byTaste = positiveVectors.some((p) => p.vector.size > 0) || wished !== null;

  const mine = new Set(owned.map((g) => g.appid));
  const maxReviews = Math.max(0, ...catalog.map((e) => e.info.reviewCount));
  const popularityOf = (count: number) => (maxReviews > 0 ? Math.log1p(count) / Math.log1p(maxReviews) : 0);

  const scores = new Map<number, number>();
  const reasons = new Map<number, Reason>();
  const parts = new Map<number, ScoreParts>();
  const vectors = new Map<number, TagVector>();
  for (const e of catalog) {
    if (!e.info.isGame || mine.has(e.deal.appid)) continue;
    const appid = e.deal.appid;
    const reputation = quality(e.info.reviewPercent, e.info.reviewCount) * (0.5 + 0.5 * popularityOf(e.info.reviewCount));
    if (!byTaste) {
      scores.set(appid, quality(e.info.reviewPercent, e.info.reviewCount));
      continue;
    }
    const vector = tagVector(e.info, rarity);
    vectors.set(appid, vector);
    // Les contributions de chaque référence ; la meilleure (parmi celles qui ont un nom) donne la raison.
    const contributions = positiveVectors
      .map(({ ref, vector: v }) => ({ ref, similarity: cosine(vector, v) }))
      .filter((c) => c.similarity > 0)
      .map((c) => ({ ...c, value: c.ref.weight * c.similarity }))
      .sort((a, b) => b.value - a.value);
    const neighbours = NEIGHBOUR_COEFFICIENTS.reduce((s, k, i) => s + k * (contributions[i]?.value ?? 0), 0) / NEIGHBOUR_NORM;
    const top = e.info.tagIds.slice(0, DESIRE_TAGS);
    const desireFit = wished && top.length > 0 ? top.reduce((s, t) => s + (wished.get(t) ?? 0), 0) / top.length : 0;
    const base = wished ? (1 - DESIRE_SHARE) * neighbours + DESIRE_SHARE * desireFit : neighbours;
    const negative = Math.max(0, ...negativeVectors.map((n) => n.weight * cosine(vector, n.vector)));
    const fit = Math.max(0, base - NEGATIVE_PENALTY * negative);
    const discount = Math.min(100, Math.max(0, e.deal.discountPct)) / 100;
    scores.set(appid, fit * (REPUTATION_FLOOR + REPUTATION_SHARE * reputation) + DISCOUNT_SHARE * discount);
    parts.set(appid, { neighbours, desires: desireFit, negative, reputation, discount });
    const named = contributions.find((c) => c.ref.name !== null && c.similarity >= MIN_REASON_SIMILARITY);
    if (named) reasons.set(appid, reasonOf(named.ref));
    else if (desireFit >= MIN_REASON_SIMILARITY) reasons.set(appid, { kind: "taste", appid: null, name: null });
  }
  return { scores: byTaste ? diversify(scores, vectors) : scores, byTaste, reasons, parts };
}

function reasonOf(ref: Reference): Reason {
  return { kind: ref.kind, appid: ref.appid, name: ref.name };
}
