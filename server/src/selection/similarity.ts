/** Ressemblance entre deux jeux : vecteurs d'étiquettes pondérés par rang et par rareté, comparés par cosinus. */
import type { GameInfo } from "../steam/models.ts";

export type TagVector = ReadonlyMap<number, number>;

/** Les étiquettes d'un jeu sont triées, les plus votées d'abord : les cinq premières pèsent plein. */
const FULL_RANK = 5;

/** Poids de chaque étiquette : son rang (1 pour les cinq premières, puis décroissant) × sa rareté dans le catalogue. */
export function tagVector(info: GameInfo, rarity: (tag: number) => number | undefined): TagVector {
  const vector = new Map<number, number>();
  info.tagIds.forEach((tag, i) => {
    const rare = rarity(tag);
    if (rare === undefined || rare <= 0 || vector.has(tag)) return;
    vector.set(tag, (i < FULL_RANK ? 1 : FULL_RANK / (i + 1)) * rare);
  });
  return vector;
}

const norms = new WeakMap<TagVector, number>();
/** La norme d'un vecteur, calculée une seule fois : un même vecteur est comparé à des milliers d'autres. */
function norm(v: TagVector): number {
  let n = norms.get(v);
  if (n === undefined) {
    n = Math.sqrt([...v.values()].reduce((s, w) => s + w * w, 0));
    norms.set(v, n);
  }
  return n;
}

/** Cosinus de deux vecteurs ; 0 si l'un est vide. */
export function cosine(a: TagVector, b: TagVector): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [tag, w] of small) dot += w * (large.get(tag) ?? 0);
  if (dot === 0) return 0;
  return dot / (norm(a) * norm(b));
}
