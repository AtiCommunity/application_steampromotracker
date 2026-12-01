import { expect, test } from "vitest";
import { canSortByPrice, DEFAULT_QUERY, viewGames } from "../src/data/view-games.ts";
import { game } from "./helpers/data.ts";

const GAMES = [
  game({ appid: 1, name: "Élan sauvage", discountPct: 60, finalCents: 900, reviewPercent: 90, reviewCount: 10, isNew: true }),
  game({ appid: 2, name: "Bravo", discountPct: 80, finalCents: 300, reviewPercent: null, reviewCount: 0, endedAt: "2026-12-01T04:00:00Z" }),
  game({ appid: 3, name: "Charlie", discountPct: 60, finalCents: 500, reviewPercent: 90, reviewCount: 900 }),
  game({ appid: 4, name: "Delta", discountPct: 50, finalCents: 500, reviewPercent: 95, reviewCount: 5, isNew: true }),
];
const ids = (query: Partial<typeof DEFAULT_QUERY>) => viewGames(GAMES, { ...DEFAULT_QUERY, ...query }).map((g) => g.appid);

test("par défaut : l'ordre du serveur", () => {
  expect(DEFAULT_QUERY).toEqual({ search: "", onlyNew: false, hideEnded: false, sort: "recommended" });
  expect(ids({})).toEqual([1, 2, 3, 4]);
});

test.each(["elan", "ÉLAN", "  Sauv "])("la recherche ignore la casse et les accents : %s", (search) => {
  expect(ids({ search })).toEqual([1]);
});

test("filtres : nouveaux seulement, terminées masquées, et les deux avec la recherche", () => {
  expect(ids({ onlyNew: true })).toEqual([1, 4]);
  expect(ids({ hideEnded: true })).toEqual([1, 3, 4]);
  expect(ids({ onlyNew: true, hideEnded: true, search: "delta" })).toEqual([4]);
});

test("tris ; à égalité, l'ordre du serveur reste", () => {
  expect(ids({ sort: "discount" })).toEqual([2, 1, 3, 4]);
  expect(ids({ sort: "price" })).toEqual([2, 3, 4, 1]);
  expect(ids({ sort: "reviews" })).toEqual([4, 3, 1, 2]);
});

test("la liste reçue n'est pas modifiée", () => {
  const before = GAMES.map((g) => g.appid);
  ids({ sort: "discount" });
  expect(GAMES.map((g) => g.appid)).toEqual(before);
});

test("les prix de deux pays ne se comparent pas", () => {
  expect(canSortByPrice(GAMES)).toBe(true);
  expect(canSortByPrice([...GAMES, game({ appid: 9, country: "US" })])).toBe(false);
  expect(canSortByPrice([])).toBe(true);
});

test("la recherche utilise la règle du serveur : ni casse ni accents", () => {
  const games = [game({ appid: 7, name: "Épée d'Éden" }), game({ appid: 8, name: "Autre" })];
  expect(viewGames(games, { ...DEFAULT_QUERY, search: "EPEE" }).map((g) => g.name)).toEqual(["Épée d'Éden"]);
});
