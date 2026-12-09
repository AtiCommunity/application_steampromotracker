import { expect, test } from "vitest";
import { scoreGames } from "../src/selection/rank.ts";
import { entry, info } from "./helpers/catalog.ts";

const own = (appid: number, playtimeMinutes: number) => ({ appid, name: "x", playtimeMinutes });
/** Les jeux du plus au moins proche des goûts ; l'ordre de l'API départage ensuite par remise, puis par identifiant. */
const ids = (...args: Parameters<typeof scoreGames>) =>
  [...scoreGames(...args).scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([appid]) => appid);
const nothing = { owned: [], ownedInfos: [] };

test("exclus : les jeux possédés et les non-jeux", () => {
  const catalog = [entry(1), entry(2, { isGame: false }), entry(3), entry(4, { discountPct: 5 })];
  expect(ids({ ...nothing, catalog, owned: [own(1, 0)] })).toEqual([3, 4]);
  // Tout le catalogue est noté, sans limite de nombre ni de remise.
  const many = Array.from({ length: 300 }, (_, i) => entry(i + 1, { discountPct: 1 + (i % 100) }));
  expect(scoreGames({ ...nothing, catalog: many }).scores.size).toBe(300);
});

test("à qualité égale, les étiquettes des jeux les plus joués passent devant", () => {
  const catalog = [entry(10, { tagIds: [2] }), entry(11, { tagIds: [1] }), entry(12)];
  const owned = [own(1, 6000), own(2, 10)];
  const ownedInfos = [info(1, { tagIds: [1] }), info(2, { tagIds: [2] })];
  expect(ids({ catalog, owned, ownedInfos})).toEqual([11, 10, 12]);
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
  expect(ids({ catalog, owned: [own(9, 0)], ownedInfos: [info(9, { tagIds: [1] })]}))
    .toEqual([2, 1]);
});

const forTaste = (...args: Parameters<typeof scoreGames>) => scoreGames(...args);

test("deux bibliothèques jouées dans des genres différents donnent deux listes différentes", () => {
  const catalog = [entry(10, { tagIds: [1] }), entry(11, { tagIds: [2] }), entry(12, { tagIds: [3] })];
  const shooter = { catalog, owned: [own(1, 5000)], ownedInfos: [info(1, { tagIds: [1] })]};
  const puzzle = { catalog, owned: [own(2, 5000)], ownedInfos: [info(2, { tagIds: [2] })]};
  expect(ids(shooter)[0]).toBe(10);
  expect(ids(puzzle)[0]).toBe(11);
  expect(forTaste(shooter).byTaste).toBe(true);
});

test("une étiquette présente dans presque tout le catalogue pèse bien moins qu'une étiquette rare", () => {
  // 19 jeux portent l'étiquette 1, un seul l'étiquette 2 ; le joueur a joué autant aux deux.
  const catalog = [
    ...Array.from({ length: 19 }, (_, i) => entry(100 + i, { tagIds: [1] })),
    entry(7, { tagIds: [2] }),
  ];
  const owned = [own(1, 3000), own(2, 3000)];
  const ownedInfos = [info(1, { tagIds: [1] }), info(2, { tagIds: [2] })];
  // L'étiquette commune ne vaut rien : le jeu rare passe devant malgré son plus grand numéro d'avis égal.
  expect(ids({ catalog, owned, ownedInfos})[0]).toBe(7);
});

test("une étiquette absente du catalogue ne fausse pas la normalisation", () => {
  // Le joueur a énormément joué à un jeu d'étiquette 99, absente du catalogue, et un peu à l'étiquette 1.
  const catalog = [
    entry(1, { tagIds: [1], reviewPercent: 50, reviewCount: 100 }),
    entry(2, { reviewPercent: 99, reviewCount: 100_000 }),
    entry(3, { tagIds: [2] }),
  ];
  const owned = [own(8, 60_000), own(9, 3000)];
  const ownedInfos = [info(8, { tagIds: [99] }), info(9, { tagIds: [1] })];
  // Normalisée parmi les étiquettes du catalogue, l'étiquette 1 pèse 1 : son jeu passe devant le très bien noté.
  expect(ids({ catalog, owned, ownedInfos})[0]).toBe(1);
});

test("l'affinité décide avant la qualité ; à affinité égale, la qualité décide", () => {
  const catalog = [
    entry(1, { tagIds: [1], reviewPercent: 50, reviewCount: 100 }),
    entry(2, { tagIds: [2], reviewPercent: 99, reviewCount: 100_000 }),
    entry(3, { tagIds: [1], reviewPercent: 95, reviewCount: 10_000 }),
    entry(4, { tagIds: [3] }),
  ];
  const owned = [own(9, 4000)];
  const ownedInfos = [info(9, { tagIds: [1] })];
  // Les deux jeux de l'étiquette 1 devant l'excellent jeu d'un autre genre ; entre eux, le mieux noté.
  expect(ids({ catalog, owned, ownedInfos}).slice(0, 3)).toEqual([3, 1, 2]);
});

test("sans jeu possédé, ou avec tous les temps à 0, byTaste est faux et l'ordre suit la qualité", () => {
  const catalog = [entry(1, { tagIds: [1], reviewPercent: 60 }), entry(2, { tagIds: [2], reviewPercent: 90 })];
  expect(forTaste({ ...nothing, catalog }).byTaste).toBe(false);
  const idle = forTaste({ catalog, owned: [own(9, 0)], ownedInfos: [info(9, { tagIds: [1] })]});
  expect([idle.byTaste, [...idle.scores].sort((a, b) => b[1] - a[1]).map(([appid]) => appid)]).toEqual([false, [2, 1]]);
});

test("une bibliothèque dont les jeux n'ont aucune étiquette donne byTaste faux", () => {
  const catalog = [entry(1, { tagIds: [1] }), entry(2, { tagIds: [2] })];
  expect(forTaste({ catalog, owned: [own(9, 5000)], ownedInfos: [info(9)]}).byTaste).toBe(false);
});

test("un jeu possédé n'est jamais proposé, même le mieux aligné sur les goûts", () => {
  const catalog = [entry(1, { tagIds: [1] }), entry(2, { tagIds: [2] })];
  expect(ids({ catalog, owned: [own(1, 9000)], ownedInfos: [info(1, { tagIds: [1] })]})).toEqual([2]);
});

/** Des jeux d'étiquettes toutes différentes : sans eux, dans un petit catalogue, une étiquette portée par presque tous ne vaut rien. */
const pad = Array.from({ length: 6 }, (_, i) => entry(200 + i, { tagIds: [500 + i] }));
const many = (n: number, tag: number) => Array.from({ length: n }, (_, i) => i + tag);

test("deux goûts : le meilleur jeu de chaque genre passe devant un jeu célèbre sans rapport", () => {
  const strategy = [1, 2, 3], story = [7, 8, 9];
  const catalog = [
    entry(10, { tagIds: strategy }), entry(11, { tagIds: story }),
    entry(12, { tagIds: [20, 21], reviewPercent: 97, reviewCount: 100_000 }),
    entry(13, { tagIds: [30], reviewPercent: 95, reviewCount: 20_000 }),
  ];
  const owned = [own(1, 5000), own(2, 5000)];
  const ownedInfos = [info(1, { tagIds: strategy }), info(2, { tagIds: story })];
  expect(ids({ catalog, owned, ownedInfos }).slice(0, 2).sort()).toEqual([10, 11]);
});

test("un jeu à peu d'étiquettes concordantes ne bat plus un excellent jeu qui en a davantage", () => {
  const catalog = [
    entry(10, { tagIds: [1], reviewPercent: 60, reviewCount: 30 }),
    entry(11, { tagIds: [1, 2, 3, 4, 5, ...many(15, 50)], reviewPercent: 96, reviewCount: 50_000 }),
    entry(12), entry(13),
  ];
  const owned = [own(1, 5000)];
  const ownedInfos = [info(1, { tagIds: [1, 2, 3, 4, 5, 6] })];
  expect(ids({ catalog, owned, ownedInfos })[0]).toBe(11);
});

test("à affinité égale, une remise forte passe devant une remise faible", () => {
  const catalog = [entry(1, { tagIds: [1], discountPct: 10 }), entry(2, { tagIds: [1], discountPct: 75 }), ...pad];
  expect(ids({ catalog, owned: [own(9, 4000)], ownedInfos: [info(9, { tagIds: [1] })] }).slice(0, 2)).toEqual([2, 1]);
});

test("porte : un jeu sans rapport avec les goûts garde un score bien plus bas, même célèbre et à −90 %", () => {
  const catalog = [
    entry(1, { tagIds: [1], reviewPercent: 70, reviewCount: 20, discountPct: 20 }),
    entry(2, { tagIds: [2], reviewPercent: 99, reviewCount: 200_000, discountPct: 90 }), ...pad,
  ];
  const { scores, parts } = scoreGames({ catalog, owned: [own(9, 4000)], ownedInfos: [info(9, { tagIds: [1] })] });
  expect(scores.get(1)!).toBeGreaterThan(scores.get(2)!);
  expect(parts.get(2)!.neighbours).toBe(0);
});

test("un jeu proche d'un jeu masqué descend ; un jeu lâché pèse moins qu'un masqué", () => {
  const catalog = [entry(10, { tagIds: [1] }), entry(11, { tagIds: [2] }), entry(12, { tagIds: [3] }), entry(13, { tagIds: [4] })];
  const owned = [own(9, 4000), own(8, 30)];
  const ownedInfos = [info(9, { tagIds: [1, 2, 3, 4] }), info(8, { tagIds: [3] })];
  const knownInfos = new Map([[77, info(77, { tagIds: [2] })]]);
  const { scores } = scoreGames({ catalog, owned, ownedInfos, hidden: [77], knownInfos });
  expect(scores.get(11)!).toBeLessThan(scores.get(10)!);
  expect(scores.get(12)!).toBeLessThan(scores.get(10)!);
  expect(scores.get(12)!).toBeGreaterThan(scores.get(11)!);
});

test("raison : le jeu le plus proche du jeu le plus joué ; jamais une référence sans nom ; rien sous le seuil", () => {
  const catalog = [entry(10, { tagIds: [1, 2] }), entry(11, { tagIds: [5] }), entry(12, { tagIds: [9] })];
  const owned = [{ appid: 1, name: "Mon jeu", playtimeMinutes: 6000 }];
  const ownedInfos = [info(1, { tagIds: [1, 2] })];
  const wishlist = [{ appid: 2, name: null }];
  const knownInfos = new Map([[2, info(2, { tagIds: [5] })]]);
  const { reasons } = scoreGames({ catalog, owned, ownedInfos, wishlist, knownInfos });
  expect(reasons.get(10)).toEqual({ kind: "played", appid: 1, name: "Mon jeu" });
  expect(reasons.get(11)).toBeUndefined();
  expect(reasons.get(12)).toBeUndefined();
});

test("cas limites : sans goût, pas de raison ; jeu sans étiquette fini ; catalogue sans avis sans NaN", () => {
  const catalog = [entry(1, { tagIds: [], reviewPercent: null, reviewCount: 0 }), entry(2, { tagIds: [1], reviewPercent: null, reviewCount: 0 }), ...pad];
  const none = scoreGames({ ...nothing, catalog });
  expect(none.reasons.size).toBe(0);
  const taste = scoreGames({ catalog, owned: [own(9, 4000)], ownedInfos: [info(9, { tagIds: [1] })] });
  for (const v of taste.scores.values()) expect(Number.isFinite(v)).toBe(true);
  expect(taste.scores.get(2)!).toBeGreaterThan(taste.scores.get(1)!);
});

test("la diversité sépare trois quasi-doublons de tête par un jeu d'un autre goût", () => {
  const A = [1, 2, 3];
  const catalog = [
    entry(10, { tagIds: A, reviewCount: 5000 }), entry(11, { tagIds: A, reviewCount: 4900 }),
    entry(12, { tagIds: A, reviewCount: 4800 }), entry(13, { tagIds: [7, 8, 9], reviewCount: 4000 }), ...pad,
  ];
  const owned = [own(1, 5000), own(2, 4000)];
  const ownedInfos = [info(1, { tagIds: A }), info(2, { tagIds: [7, 8, 9] })];
  const order = ids({ catalog, owned, ownedInfos });
  expect(order.indexOf(13)).toBeLessThan(3);
  expect(order[0]).toBe(10);
});
