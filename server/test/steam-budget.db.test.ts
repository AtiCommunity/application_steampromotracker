import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { purgeStale } from "../src/db/purge.ts";
import { DEFAULT_DAILY_CALLS, parseDailyLimit, SteamBudget, SteamBudgetExhausted } from "../src/steam/budget.ts";
import { SteamUnavailable } from "../src/steam/errors.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE steam_calls"); });

function setup(dailyLimit = 10, at = "2026-12-12T10:00:00Z") {
  const clock = { now: new Date(at) };
  const logs: string[] = [];
  const budget = new SteamBudget({ pool: db.pool, now: () => clock.now, dailyLimit, log: (l) => logs.push(l) });
  const calls: string[] = [];
  const inner = { getJson: async (url: string) => { calls.push(url); return {}; } };
  return { budget, clock, logs, calls, inner };
}

test("chaque appel est compté par usage ; au plafond, l'appel n'est pas fait", async () => {
  const { budget, inner, calls } = setup(4);
  const catalogue = budget.wrap(inner, "catalogue");
  const comptes = budget.wrap(inner, "comptes");
  await catalogue.getJson("a", {}); await catalogue.getJson("b", {}); await comptes.getJson("c", {}); await comptes.getJson("d", {});
  await expect(catalogue.getJson("e", {})).rejects.toBeInstanceOf(SteamBudgetExhausted);
  expect(calls).toEqual(["a", "b", "c", "d"]);
  expect(await budget.used()).toBe(4);
  expect((await budget.history()).map((r) => [r.kind, r.calls])).toEqual([["catalogue", 2], ["comptes", 2]]);
});

test("l'épuisement se traite comme une panne de Steam", async () => {
  const { budget, inner } = setup(1);
  const http = budget.wrap(inner, "x");
  await http.getJson("a", {});
  await expect(http.getJson("b", {})).rejects.toBeInstanceOf(SteamUnavailable);
});

test("priorité basse : s'arrête à la moitié du plafond, la haute continue", async () => {
  const { budget, inner, calls } = setup(10);
  const low = budget.wrap(inner, "noms", "low");
  const high = budget.wrap(inner, "catalogue");
  for (let i = 0; i < 5; i++) await low.getJson(`l${i}`, {});
  await expect(low.getJson("l5", {})).rejects.toBeInstanceOf(SteamBudgetExhausted);
  for (let i = 0; i < 5; i++) await high.getJson(`h${i}`, {});
  await expect(high.getJson("h5", {})).rejects.toBeInstanceOf(SteamBudgetExhausted);
  expect(calls).toHaveLength(10);
});

test("le compteur repart à zéro le lendemain (UTC) et survit à un nouveau SteamBudget", async () => {
  const { budget, inner, clock } = setup(2);
  const http = budget.wrap(inner, "x");
  await http.getJson("a", {}); await http.getJson("b", {});
  const again = new SteamBudget({ pool: db.pool, now: () => clock.now, dailyLimit: 2 });
  await expect(again.wrap(inner, "x").getJson("c", {})).rejects.toBeInstanceOf(SteamBudgetExhausted);
  clock.now = new Date("2026-12-13T00:00:01Z");
  await again.wrap(inner, "x").getJson("d", {});
  expect(await again.used()).toBe(1);
});

test("le journal annonce 50 %, 80 % et l'arrêt, une fois chacun par jour, sans clé ni adresse", async () => {
  const { budget, inner, logs } = setup(10);
  const http = budget.wrap(inner, "x");
  for (let i = 0; i < 10; i++) await http.getJson(`https://secret/${i}`, { key: "CLE" });
  await expect(http.getJson("z", {})).rejects.toThrow();
  await expect(http.getJson("z", {})).rejects.toThrow();
  expect(logs.map((l) => l.replace(/\(.*?\)/g, ""))).toEqual([
    "budget Steam : 50 % du plafond du jour ",
    "budget Steam : 80 % du plafond du jour ",
    "budget Steam : plafond du jour atteint , appels suspendus jusqu'à demain",
  ]);
  expect(logs.join("")).not.toMatch(/CLE|secret/);
});

test("plafond : variable invalide ou trop basse → valeur par défaut ; les anciens jours sont purgés", async () => {
  expect(parseDailyLimit(undefined)).toBe(DEFAULT_DAILY_CALLS);
  expect(parseDailyLimit("abc")).toBe(DEFAULT_DAILY_CALLS);
  expect(parseDailyLimit("5")).toBe(DEFAULT_DAILY_CALLS);
  expect(parseDailyLimit("12000")).toBe(12000);
  await db.pool.query("INSERT INTO steam_calls VALUES ('2026-09-01', 'x', 3), ('2026-12-10', 'x', 3)");
  await purgeStale(db.pool, new Date("2026-12-12T10:00:00Z"));
  expect((await db.pool.query("SELECT day::text FROM steam_calls")).rows).toEqual([{ day: "2026-12-10" }]);
});
