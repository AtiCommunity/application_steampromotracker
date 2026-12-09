import { expect, test } from "vitest";
import { diversify } from "../src/selection/diversify.ts";
import type { TagVector } from "../src/selection/similarity.ts";

const vec = (...tags: number[]): TagVector => new Map(tags.map((t) => [t, 1]));
const order = (m: Map<number, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([id]) => id);

test("un quasi-doublon de tête passe après un jeu d'un autre goût", () => {
  const scores = new Map([[1, 1], [2, 0.98], [3, 0.9]]);
  const vectors = new Map([[1, vec(1, 2, 3)], [2, vec(1, 2, 3)], [3, vec(7, 8)]]);
  expect(order(diversify(scores, vectors))).toEqual([1, 3, 2]);
});

test("les scores rendus sont strictement décroissants, au-dessus des jeux hors du haut", () => {
  const scores = new Map(Array.from({ length: 10 }, (_, i) => [i + 1, 1 - i * 0.01] as [number, number]));
  const vectors = new Map([...scores.keys()].map((id) => [id, vec(1)] as [number, TagVector]));
  const out = diversify(scores, vectors, { top: 5 });
  const head = order(out).slice(0, 5).map((id) => out.get(id)!);
  for (let i = 1; i < head.length; i++) expect(head[i]!).toBeLessThan(head[i - 1]!);
  for (const id of [6, 7, 8, 9, 10]) {
    expect(out.get(id)).toBe(scores.get(id));
    expect(out.get(id)!).toBeLessThan(head[4]!);
  }
  expect(order(out).slice(5)).toEqual([6, 7, 8, 9, 10]);
});

test("entrée vide, un seul jeu, ou top plus grand que la liste : sans erreur", () => {
  expect(diversify(new Map(), new Map()).size).toBe(0);
  expect(diversify(new Map([[1, 0.5]]), new Map()).get(1)).toBe(0.5);
  const two = diversify(new Map([[1, 0.5], [2, 0.4]]), new Map(), { top: 50 });
  expect(order(two)).toEqual([1, 2]);
});

test("des scores tous nuls restent inchangés", () => {
  const zero = new Map([[1, 0], [2, 0]]);
  expect(diversify(zero, new Map())).toEqual(zero);
});
