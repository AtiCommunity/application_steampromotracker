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
  const owned = [own(8, 60_000), own(9, 30)];
  const ownedInfos = [info(8, { tagIds: [99] }), info(9, { tagIds: [1] })];
  // Normalisée parmi les étiquettes du catalogue, l'étiquette 1 pèse 1 : son jeu passe devant le très bien noté.
  expect(ids({ catalog, owned, ownedInfos})[0]).toBe(1);
});

test("l'affinité décide avant la qualité (0,9 / 0,1) ; à affinité égale, la qualité décide", () => {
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
