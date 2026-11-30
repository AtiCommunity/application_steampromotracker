import { expect, test } from "vitest";
import { selectGames } from "../src/selection/rank.ts";
import { entry, info } from "./helpers/catalog.ts";

const own = (appid: number, playtimeMinutes: number) => ({ appid, name: "x", playtimeMinutes });
const ids = (...args: Parameters<typeof selectGames>) => selectGames(...args).map((e) => e.deal.appid);
const nothing = { owned: [], ownedInfos: [], minDiscount: 50 };

test("exclus : possédés, non-jeux, remise sous le seuil ; 50 au plus", () => {
  const catalog = [entry(1), entry(2, { isGame: false }), entry(3, { discountPct: 69 }), entry(4, { discountPct: 70 })];
  expect(ids({ ...nothing, catalog, owned: [own(1, 0)], minDiscount: 70 })).toEqual([4]);
  const many = Array.from({ length: 60 }, (_, i) => entry(i + 1));
  expect(selectGames({ ...nothing, catalog: many })).toHaveLength(50);
});

test("à qualité égale, les étiquettes des jeux les plus joués passent devant", () => {
  const catalog = [entry(10, { tagIds: [2] }), entry(11, { tagIds: [1] }), entry(12)];
  const owned = [own(1, 6000), own(2, 10)];
  const ownedInfos = [info(1, { tagIds: [1] }), info(2, { tagIds: [2] })];
  expect(ids({ catalog, owned, ownedInfos, minDiscount: 50 })).toEqual([11, 10, 12]);
});

test("à affinité égale, beaucoup d'avis très bons battent quelques avis parfaits ; le mal noté reste", () => {
  const catalog = [
    entry(1, { reviewPercent: 20, reviewCount: 1000 }),
    entry(2, { reviewPercent: 100, reviewCount: 3 }),
    entry(3, { reviewPercent: 95, reviewCount: 5000 }),
    entry(4, { reviewPercent: null, reviewCount: 0 }),
  ];
  expect(ids({ ...nothing, catalog })).toEqual([3, 2, 1, 4]);
});

test("bibliothèque vide ou jamais jouée : classement par qualité", () => {
  const catalog = [entry(1, { tagIds: [1], reviewPercent: 60 }), entry(2, { tagIds: [2], reviewPercent: 90 })];
  expect(ids({ ...nothing, catalog })).toEqual([2, 1]);
  expect(ids({ catalog, owned: [own(9, 0)], ownedInfos: [info(9, { tagIds: [1] })], minDiscount: 50 }))
    .toEqual([2, 1]);
});

test("à score égal : remise la plus forte, puis plus petit identifiant", () => {
  const catalog = [entry(3, { discountPct: 60 }), entry(2, { discountPct: 60 }), entry(5, { discountPct: 90 })];
  expect(ids({ ...nothing, catalog })).toEqual([5, 2, 3]);
});
