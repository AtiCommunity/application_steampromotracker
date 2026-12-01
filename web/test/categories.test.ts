import { expect, test } from "vitest";
import type { Game, WeekResponse } from "../../server/src/api.ts";
import { categoryGames, rankedFromKept, type ListCategory } from "../src/data/categories.ts";
import { game, week } from "./helpers/data.ts";

const ids = (w: WeekResponse, category: ListCategory) => categoryGames(w, category).map((g) => g.appid);
const ENDED = "2026-12-01T04:00:00.000Z";

test("« Pour vous » et Nouveautés gardent l'ordre reçu", () => {
  const w = week("2026-11-30", [
    game({ appid: 3, isNew: true }), game({ appid: 1 }), game({ appid: 2, forYou: false, isNew: true }),
  ]);
  expect(ids(w, "forYou")).toEqual([3, 1]);
  expect(ids(w, "news")).toEqual([3, 2]);
});

test("semaine classée : seuls les jeux marqués, ordonnés par la règle de la catégorie, terminés à la fin", () => {
  const w = week("2026-11-30", [
    game({ appid: 1, topRated: true, reviewPercent: 80, reviewCount: 1000 }),
    game({ appid: 2, topRated: true, reviewPercent: 99, reviewCount: 1000, endedAt: ENDED }),
    game({ appid: 3, topRated: true, reviewPercent: 95, reviewCount: 1000, topDiscount: true, discountPct: 60 }),
    game({ appid: 4, reviewPercent: 100, reviewCount: 9000 }),
    game({ appid: 5, topDiscount: true, discountPct: 90 }),
    game({ appid: 6, topDiscount: true, discountPct: 95, endedAt: ENDED }),
  ]);
  expect(ids(w, "topRated")).toEqual([3, 1, 2]);
  expect(ids(w, "discounts")).toEqual([5, 3, 6]);
  expect(rankedFromKept(w)).toBe(false);
});

test("semaine classée : une catégorie peut dépasser 30 jeux", () => {
  const w = week("2026-11-30", Array.from({ length: 34 }, (_, i) => game({ appid: i + 1, topRated: true })));
  expect(categoryGames(w, "topRated")).toHaveLength(34);
});

test("semaine sans classement : formée des jeux gardés, avec les mêmes règles, 30 au plus", () => {
  const w = week("2026-11-23", [
    game({ appid: 1, reviewPercent: null, reviewCount: 0, discountPct: 95 }),
    game({ appid: 2, reviewPercent: 60, reviewCount: 800, discountPct: 90 }),
    game({ appid: 3, reviewPercent: 90, reviewCount: 49, discountPct: 85 }),
    game({ appid: 4, reviewPercent: 98, reviewCount: 5000, discountPct: 70, endedAt: ENDED }),
    ...Array.from({ length: 32 }, (_, i) => game({ appid: 10 + i, reviewPercent: 80, reviewCount: 100, discountPct: 50 })),
  ], false);
  expect(rankedFromKept(w)).toBe(true);
  const rated = ids(w, "topRated");
  expect(rated).toHaveLength(30);
  expect(rated).not.toContain(1);
  // Terminé : il passe derrière les jeux encore en promo, donc hors des 30.
  expect(rated).not.toContain(4);
  const discounts = ids(w, "discounts");
  expect(discounts).toHaveLength(30);
  expect(discounts.filter((id) => id < 10)).toEqual([]);
});

test("semaine à l'ancien format : « Pour vous » complet, classements formés des jeux gardés", () => {
  const old = (appid: number, discountPct: number) => {
    const { forYou: _a, topRated: _b, topDiscount: _c, ...rest } = game({ appid, discountPct });
    return rest as Game;
  };
  const w = { weekStart: "2026-11-23", games: [old(1, 60), old(2, 80)] } as WeekResponse;
  expect(ids(w, "forYou")).toEqual([1, 2]);
  expect(ids(w, "discounts")).toEqual([2, 1]);
  expect(ids(w, "topRated")).toEqual([2, 1]);
  expect(rankedFromKept(w)).toBe(true);
});

test("la liste reçue n'est pas modifiée", () => {
  const w = week("2026-11-30", [game({ appid: 1, discountPct: 50, topDiscount: true }),
    game({ appid: 2, discountPct: 90, topDiscount: true })]);
  categoryGames(w, "discounts");
  expect(w.games.map((g) => g.appid)).toEqual([1, 2]);
});

test("« À offrir » rend les jeux possédés de la semaine, dans l'ordre reçu", () => {
  const gifts = [game({ appid: 7, forYou: false }), game({ appid: 8, forYou: false })];
  const w = week("2026-11-30", [game({ appid: 1 })], true, gifts);
  expect(ids(w, "gifts")).toEqual([7, 8]);
  expect(ids(w, "forYou")).toEqual([1]);
});

test("une semaine gardée sur l'appareil sans le champ `gifts` donne une liste vide", () => {
  const { gifts: _gifts, ...saved } = week("2026-11-30", [game({ appid: 1 })]);
  expect(categoryGames(saved as WeekResponse, "gifts")).toEqual([]);
});
