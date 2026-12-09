/** Diversité : pertinence marginale maximale sur les premiers jeux, pour éviter dix quasi-doublons d'affilée. */
import { cosine, type TagVector } from "./similarity.ts";

export const DIVERSITY_TOP = 200;
export const DIVERSITY_LAMBDA = 0.75;
const MIN_STEP = 1e-5;

/**
 * Réordonne les `top` premiers jeux (le suivant est celui qui garde le meilleur compromis entre son score et
 * sa différence avec les jeux déjà choisis) et réécrit leurs scores, strictement décroissants et tous au-dessus
 * des jeux suivants, qui gardent le leur : l'ordre `score DESC` de la base donne alors l'ordre voulu.
 */
export function diversify(
  scores: ReadonlyMap<number, number>,
  vectors: ReadonlyMap<number, TagVector>,
  options: { top?: number; lambda?: number } = {},
): Map<number, number> {
  const { top = DIVERSITY_TOP, lambda = DIVERSITY_LAMBDA } = options;
  const sorted = [...scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const head = sorted.slice(0, top);
  const result = new Map(scores);
  if (head.length < 2 || head[0]![1] <= 0) return result;
  const best = head[0]![1];
  const floor = head[head.length - 1]![1];
  const pool = head.map(([appid, score]) => ({ appid, relevance: score / best }));
  const chosen: number[] = [];
  const empty: TagVector = new Map();
  while (pool.length > 0) {
    let pick = 0;
    let pickValue = -Infinity;
    pool.forEach((c, i) => {
      const mine = vectors.get(c.appid) ?? empty;
      const similar = chosen.reduce((m, id) => Math.max(m, cosine(mine, vectors.get(id) ?? empty)), 0);
      const value = lambda * c.relevance - (1 - lambda) * similar;
      if (value > pickValue) { pickValue = value; pick = i; }
    });
    chosen.push(pool.splice(pick, 1)[0]!.appid);
  }
  const step = Math.max(MIN_STEP, (best - floor) / (chosen.length - 1));
  chosen.forEach((appid, k) => result.set(appid, floor + (chosen.length - k) * step));
  return result;
}
