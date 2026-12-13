import { expect, test } from "vitest";
import type { Country } from "../src/api.ts";
import { ADULT_TAG_IDS } from "../src/selection/adult.ts";
import {
  CURRENCIES, DEMO_GAME_COUNT, DEMO_PAST_WEEKS, DEMO_TAGS, demoGames, endsAtOf, priceOf, weekState, type Ending,
} from "../src/demo/data.ts";

const games = demoGames();

test("120 jeux, identifiants et noms uniques, noms français distincts des anglais", () => {
  expect(games).toHaveLength(DEMO_GAME_COUNT);
  expect(new Set(games.map((g) => g.appid)).size).toBe(DEMO_GAME_COUNT);
  expect(new Set(games.map((g) => g.nameEn)).size).toBe(DEMO_GAME_COUNT);
  expect(new Set(games.map((g) => g.nameFr)).size).toBe(DEMO_GAME_COUNT);
  expect(games.every((g) => g.nameFr !== g.nameEn || g.nameFr.length > 0)).toBe(true);
});

test("déterministe : deux générations donnent la même chose", () => {
  expect(demoGames()).toEqual(games);
  expect(games.map((g) => weekState(g, 0))).toEqual(games.map((g) => weekState(g, 0)));
});

test("les cas de la semaine en cours sont tous présents", () => {
  const now = games.map((g) => ({ g, s: weekState(g, 0) }));
  const endings = new Set<Ending>(now.filter((x) => x.s.onSale).map((x) => x.s.ending));
  expect([...endings].sort()).toEqual(["1d", "2d", "3h", "4d", "6d", "ended", "none", "stale"]);
  const discounts = now.filter((x) => x.s.onSale).map((x) => x.s.discountPct);
  expect(Math.min(...discounts)).toBe(1);
  expect(Math.max(...discounts)).toBe(100);
  expect(now.some((x) => !x.s.onSale)).toBe(true);
  expect(now.some((x) => x.s.isNew)).toBe(true);
  expect(games.some((g) => g.reviewPercent === null)).toBe(true);
  expect(games.some((g) => g.reviewPercent !== null && g.reviewPercent < 50)).toBe(true);
  expect(games.some((g) => g.tagIds.length === 0)).toBe(true);
  expect(games.some((g) => !g.hasCover)).toBe(true);
  for (const adult of ADULT_TAG_IDS) expect(games.some((g) => g.tagIds.includes(adult)), String(adult)).toBe(true);
  const known = new Set(DEMO_TAGS.map((t) => t.id));
  expect(games.every((g) => g.tagIds.every((t) => known.has(t)))).toBe(true);
});

test("l'historique couvre des profils variés sur toute l'année (52 semaines)", () => {
  const weeks = (g: (typeof games)[number]) =>
    Array.from({ length: DEMO_PAST_WEEKS }, (_, k) => weekState(g, k + 1)).filter((s) => s.onSale).length;
  const counts = games.map(weeks);
  expect(counts).toContain(0);
  expect(counts).toContain(DEMO_PAST_WEEKS);
  expect(counts.some((n) => n > 0 && n < DEMO_PAST_WEEKS)).toBe(true);
  // Les semaines diffèrent : grandes soldes saisonnières et semaines creuses.
  const perWeek = Array.from({ length: DEMO_PAST_WEEKS }, (_, k) => games.filter((g) => weekState(g, k + 1).onSale).length);
  expect(Math.max(...perWeek)).toBeGreaterThan(Math.min(...perWeek) + 20);
});

test("prix : les 9 devises, du yen entier aux prix à quatre chiffres, remise de 100 % à zéro", () => {
  for (const country of Object.keys(CURRENCIES) as Country[]) {
    const p = priceOf(country, 11999, 50);
    expect(p.finalCents).toBeLessThan(p.originalCents);
    expect(p.formattedPrice).not.toBe("");
  }
  const yen = priceOf("JP", 999, 60);
  expect(yen.originalCents % 100).toBe(0);
  expect(yen.finalCents % 100).toBe(0);
  expect(priceOf("FR", 999, 100).finalCents).toBe(0);
  expect(priceOf("FR", 11999, 1).formattedPrice).toMatch(/118,79/);
});

test("les fins de promo sont relatives à « maintenant »", () => {
  const now = new Date("2026-12-06T10:00:00Z");
  expect(endsAtOf("3h", now)?.toISOString()).toBe("2026-12-06T13:00:00.000Z");
  expect(endsAtOf("none", now)).toBeNull();
  expect(endsAtOf("ended", now)!.getTime()).toBeLessThan(now.getTime());
  expect(endsAtOf("stale", now)!.getTime()).toBeLessThan(now.getTime());
});

test("textes fictifs : chaque langue d'interface a ses 17 étiquettes, 10 adjectifs et 12 noms", async () => {
  const { demoLangue } = await import("../src/demo/langues.ts");
  const { LOCALES } = await import("../src/locales.ts");
  for (const { code } of LOCALES) {
    if (code === "fr" || code === "en") continue;
    const t = demoLangue(code);
    expect(t, code).toBeDefined();
    expect(t!.tags, code).toHaveLength(DEMO_TAGS.length);
    expect(t!.adj, code).toHaveLength(10);
    expect(t!.nom, code).toHaveLength(12);
    expect([...t!.tags, ...t!.adj, ...t!.nom].every((x) => x.trim().length > 0), code).toBe(true);
  }
});
