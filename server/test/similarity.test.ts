import { expect, test } from "vitest";
import { cosine, tagVector } from "../src/selection/similarity.ts";
import { info } from "./helpers/catalog.ts";

const rarity = (tag: number) => (tag === 99 ? undefined : tag === 98 ? 0 : 1);

test("les cinq premières étiquettes pèsent plein, les suivantes de moins", () => {
  const v = tagVector(info(1, { tagIds: [1, 2, 3, 4, 5, 6, 7] }), rarity);
  expect(v.get(1)).toBe(1);
  expect(v.get(5)).toBe(1);
  expect(v.get(6)!).toBeLessThan(1);
  expect(v.get(7)!).toBeLessThan(v.get(6)!);
});

test("la rareté multiplie ; une étiquette inconnue ou de rareté nulle est absente", () => {
  const v = tagVector(info(1, { tagIds: [1, 98, 99] }), (t) => (t === 1 ? 2 : t === 98 ? 0 : undefined));
  expect(v.get(1)).toBe(2);
  expect(v.has(98)).toBe(false);
  expect(v.has(99)).toBe(false);
});

test("cosinus : identiques 1, disjoints 0, vide 0 sans NaN, symétrique", () => {
  const a = tagVector(info(1, { tagIds: [1, 2, 3] }), rarity);
  const b = tagVector(info(2, { tagIds: [1, 2, 3] }), rarity);
  const c = tagVector(info(3, { tagIds: [7, 8] }), rarity);
  const partial = tagVector(info(4, { tagIds: [1, 9] }), rarity);
  const empty = tagVector(info(5, { tagIds: [] }), rarity);
  expect(cosine(a, b)).toBeCloseTo(1);
  expect(cosine(a, c)).toBe(0);
  expect(cosine(a, empty)).toBe(0);
  expect(cosine(empty, empty)).toBe(0);
  expect(cosine(a, partial)).toBeCloseTo(cosine(partial, a));
  expect(cosine(a, partial)).toBeGreaterThan(0);
  expect(cosine(a, partial)).toBeLessThan(1);
});
