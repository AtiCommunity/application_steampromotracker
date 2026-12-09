import { expect, test } from "vitest";
import { buildReferences } from "../src/selection/references.ts";
import { info } from "./helpers/catalog.ts";

const now = new Date("2026-12-09T12:00:00Z");
const own = (appid: number, playtimeMinutes: number, recentMinutes?: number) =>
  ({ appid, name: `Jeu ${appid}`, playtimeMinutes, ...(recentMinutes === undefined ? {} : { recentMinutes }) });
const infosOf = (...appids: number[]) => new Map(appids.map((a) => [a, info(a, { tagIds: [a] })]));
const base = { now, owned: [], infos: new Map(), follows: [], wishlist: [], hidden: [] };
const weightOf = (r: { positives: { appid: number; weight: number }[] }, appid: number) =>
  r.positives.find((p) => p.appid === appid)?.weight;

test("le poids suit le temps joué, relatif au 90e centile de la bibliothèque", () => {
  const owned = [own(1, 100_000), ...Array.from({ length: 20 }, (_, i) => own(10 + i, 600))];
  const r = buildReferences({ ...base, owned, infos: infosOf(1, ...owned.map((g) => g.appid)) });
  expect(weightOf(r, 1)).toBe(1);
  // Un jeu à 2000 h n'écrase pas les autres : 600 min est le 90e centile, donc pèse plein.
  expect(weightOf(r, 10)).toBeCloseTo(1);
  const half = buildReferences({ ...base, owned: [own(1, 6000), own(2, 300)], infos: infosOf(1, 2) });
  expect(weightOf(half, 2)!).toBeLessThan(weightOf(half, 1)!);
  expect(weightOf(half, 2)!).toBeGreaterThan(0);
});

test("le temps récent majore le poids jusqu'à ×1,5, plafonné à 1", () => {
  const r = buildReferences({ ...base, owned: [own(1, 6000), own(2, 300), own(3, 300, 600)], infos: infosOf(1, 2, 3) });
  expect(weightOf(r, 3)!).toBeCloseTo(Math.min(1, weightOf(r, 2)! * 1.5));
  expect(weightOf(r, 1)).toBe(1);
});

test("♥ : décroissance sur 30 jours ; souhait : 0,6 avec nom possiblement inconnu", () => {
  const month = new Date(now.getTime() - 30 * 86_400_000);
  const r = buildReferences({ ...base, infos: infosOf(5, 6, 7),
    follows: [{ appid: 5, name: "Cinq", at: month }, { appid: 6, name: "Six", at: now }],
    wishlist: [{ appid: 7, name: null }] });
  expect(weightOf(r, 5)).toBeCloseTo(0.5);
  expect(r.positives.find((p) => p.appid === 6)).toMatchObject({ kind: "liked", weight: 1, name: "Six" });
  expect(r.positives.find((p) => p.appid === 7)).toMatchObject({ kind: "wishlist", weight: 0.6, name: null });
});

test("possédé et suivi : une seule référence, la plus forte", () => {
  const r = buildReferences({ ...base, owned: [own(1, 6000), own(2, 10)], infos: infosOf(1, 2),
    follows: [{ appid: 1, name: "Un", at: now }, { appid: 2, name: "Deux", at: now }] });
  expect(r.positives.filter((p) => p.appid === 1)).toHaveLength(1);
  expect(r.positives.filter((p) => p.appid === 2)).toHaveLength(1);
  expect(weightOf(r, 2)).toBe(1);
});

test("jeux jamais joués : aucune référence positive", () => {
  const r = buildReferences({ ...base, owned: [own(1, 0), own(2, 0)], infos: infosOf(1, 2) });
  expect(r.positives).toEqual([]);
  expect(r.negatives).toEqual([]);
});

test("au plus 40 positives (les plus fortes) et 20 négatives", () => {
  const owned = Array.from({ length: 60 }, (_, i) => own(i + 1, 1000 + i * 100));
  const hidden = Array.from({ length: 30 }, (_, i) => 1000 + i);
  const r = buildReferences({ ...base, owned, hidden, infos: infosOf(...owned.map((g) => g.appid), ...hidden) });
  expect(r.positives).toHaveLength(40);
  expect(r.positives.some((p) => p.appid === 60)).toBe(true);
  expect(r.positives.some((p) => p.appid === 1)).toBe(false);
  expect(r.negatives).toHaveLength(20);
});

test("négatifs : masqué 1, lâché 0,3 ; un lâché récent n'en est pas un", () => {
  const r = buildReferences({ ...base, owned: [own(1, 30), own(2, 30, 20), own(3, 5000)], hidden: [9],
    infos: infosOf(1, 2, 3, 9) });
  expect(r.negatives.find((n) => n.appid === 9)?.weight).toBe(1);
  expect(r.negatives.find((n) => n.appid === 1)?.weight).toBe(0.3);
  expect(r.negatives.some((n) => n.appid === 2)).toBe(false);
  expect(r.positives.some((p) => p.appid === 1)).toBe(false);
});

test("un jeu masqué, aussi possédé, suivi et en souhait, n'est que négatif, une fois", () => {
  const r = buildReferences({ ...base, owned: [own(4, 9000)], hidden: [4], infos: infosOf(4),
    follows: [{ appid: 4, name: "Quatre", at: now }], wishlist: [{ appid: 4, name: "Quatre" }] });
  expect(r.positives).toEqual([]);
  expect(r.negatives).toHaveLength(1);
});

test("une référence sans informations connues est ignorée", () => {
  const r = buildReferences({ ...base, owned: [own(1, 5000)], hidden: [2], infos: new Map() });
  expect(r.positives).toEqual([]);
  expect(r.negatives).toEqual([]);
});
