import { expect, test } from "vitest";
import { desireWeights, DAY_MS } from "../src/selection/desires.ts";
import { scoreGames } from "../src/selection/rank.ts";
import { entry, info } from "./helpers/catalog.ts";

const now = new Date("2026-12-07T05:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
const empty = { now, recentPlay: [], follows: [], wishlist: [], interests: [], pins: [], drops: [], infos: [] };
/** Un catalogue où chaque étiquette est portée par un seul jeu parmi quatre : même rareté partout. */
const catalog = [entry(10, { tagIds: [1] }), entry(11, { tagIds: [2] }), entry(12, { tagIds: [3] }), entry(13, { tagIds: [4] })];

test("sans aucun signal : aucune envie", () => {
  expect(desireWeights({ ...empty, catalog }).size).toBe(0);
});

test("un jeu joué ces deux dernières semaines fait monter ses étiquettes", () => {
  const w = desireWeights({ ...empty, catalog, infos: [info(1, { tagIds: [1] })], recentPlay: [{ appid: 1, minutes: 600 }] });
  expect(w.get(1)).toBe(1);
  expect(w.has(2)).toBe(false);
});

test("un ♥ récent pèse plus qu'un ♥ ancien", () => {
  const infos = [info(1, { tagIds: [1] }), info(2, { tagIds: [2] })];
  const w = desireWeights({ ...empty, catalog, infos, follows: [{ appid: 1, at: ago(2) }, { appid: 2, at: ago(90) }] });
  expect(w.get(1)).toBe(1);
  expect(w.get(2)!).toBeLessThan(0.3);
});

test("la liste de souhaits compte, sans date", () => {
  const w = desireWeights({ ...empty, catalog, infos: [info(1, { tagIds: [3] })], wishlist: [1] });
  expect(w.get(3)).toBe(1);
});

test("les étiquettes filtrées dans « Tout » s'estompent avec le temps", () => {
  const recent = desireWeights({ ...empty, catalog, interests: [{ tagId: 1, weight: 3, at: ago(0) }, { tagId: 2, weight: 3, at: ago(28) }] });
  expect(recent.get(1)).toBe(1);
  expect(recent.get(2)!).toBeCloseTo(0.25, 2);
});

test("épinglée : poids 1 ; retirée : absente même avec des signaux", () => {
  const infos = [info(1, { tagIds: [1] })];
  const w = desireWeights({ ...empty, catalog, infos, follows: [{ appid: 1, at: ago(0) }], pins: [4], drops: [1] });
  expect(w.get(4)).toBe(1);
  expect(w.has(1)).toBe(false);
});

test("une étiquette rare dans le catalogue pèse plus qu'une étiquette portée par presque tous", () => {
  const big = [...Array.from({ length: 19 }, (_, i) => entry(100 + i, { tagIds: [1] })), entry(7, { tagIds: [2] })];
  const infos = [info(1, { tagIds: [1] }), info(2, { tagIds: [2] })];
  const w = desireWeights({ ...empty, catalog: big, infos, follows: [{ appid: 1, at: ago(0) }, { appid: 2, at: ago(0) }] });
  expect(w.get(2)).toBe(1);
  expect(w.get(1) ?? 0).toBeLessThan(0.2);
});

test("Antoine : peu d'incrémentaux possédés, mais des envies d'incrémentaux, les font passer devant", () => {
  const INCR = 9, ACTION = 1;
  const cat = [entry(50, { tagIds: [INCR] }), entry(51, { tagIds: [ACTION] }), entry(52, { tagIds: [5] })];
  const owned = [{ appid: 1, name: "x", playtimeMinutes: 20000 }];
  const ownedInfos = [info(1, { tagIds: [ACTION] })];
  const order = (desires?: Map<number, number>) =>
    [...scoreGames({ catalog: cat, owned, ownedInfos, ...(desires ? { desires } : {}) }).scores]
      .sort((a, b) => b[1] - a[1]).map(([id]) => id);
  expect(order()[0]).toBe(51);
  expect(order(new Map([[INCR, 1]]))[0]).toBe(50);
});

test("une étiquette retirée n'est plus comptée dans les goûts de fond", () => {
  const cat = [entry(50, { tagIds: [9] }), entry(51, { tagIds: [1] }), entry(52), entry(53), entry(54)];
  const base = { catalog: cat, owned: [{ appid: 1, name: "x", playtimeMinutes: 5000 }], ownedInfos: [info(1, { tagIds: [1] })] };
  expect([...scoreGames(base).scores].sort((a, b) => b[1] - a[1])[0]![0]).toBe(51);
  const dropped = scoreGames({ ...base, drops: new Set([1]) });
  expect(dropped.byTaste).toBe(false);
});
