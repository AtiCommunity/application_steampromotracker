import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { lastRun, loadInfos, loadOnSale, missingInfos, saveCatalogRun, saveInfos } from "../src/catalog/store.ts";
import { entry, info } from "./helpers/catalog.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE catalog_games, catalog_runs, game_infos CASCADE"); });

// Semaine du lundi 30 novembre 2026 ; 5 h de Paris = 4 h UTC en hiver.
const MONDAY = new Date("2026-11-30T04:00:00Z");
const TUESDAY = new Date("2026-12-01T04:00:00Z");
const NEXT_WEEK = new Date("2026-12-07T04:00:00Z");
const save = (now: Date, entries: ReturnType<typeof entry>[], endedAppids: number[] = [], country: "FR" | "US" = "FR") =>
  saveCatalogRun(db.pool, { country, now, entries, endedAppids });
const games = async () => (await db.pool.query(
  `SELECT appid, discount_pct AS d, best_discount_pct AS best, first_run_id AS first, last_run_id AS last,
     ended_at, final_cents AS price, search_name AS s FROM catalog_games ORDER BY appid`)).rows;

test("un relevé de 30 000 jeux s'écrit d'un coup et se relit en entier", async () => {
  const entries = Array.from({ length: 30_000 }, (_, i) => entry(i + 1, { tagIds: [(i + 1) % 7, 3] }));
  const run = await save(MONDAY, entries);
  expect(run).toMatchObject({ country: "FR", weekStart: "2026-11-30", collectedAt: MONDAY });
  const loaded = await loadOnSale(db.pool, "FR", "2026-11-30");
  expect(loaded).toHaveLength(30_000);
  const sample = loaded.find((e) => e.deal.appid === 12_345)!;
  expect(sample.deal).toMatchObject({ name: "Jeu 12345", discountPct: 60, finalCents: 400, formattedPrice: "4,00€", endsAt: null });
  expect(sample.info).toMatchObject({ appid: 12_345, tagIds: [12_345 % 7, 3], reviewPercent: 80, reviewCount: 100, isGame: true });
}, 60_000);

test("un second relevé de la semaine garde la première apparition, met à jour le prix et garde la meilleure remise", async () => {
  const first = await save(MONDAY, [entry(1, { discountPct: 60 })]);
  const second = await save(TUESDAY, [{ ...entry(1, { discountPct: 75 }), deal: { ...entry(1).deal, discountPct: 75, finalCents: 250 } }]);
  const third = await save(new Date("2026-12-02T04:00:00Z"), [entry(1, { discountPct: 50 })]);
  expect(second.id).toBeGreaterThan(first.id);
  expect(await games()).toEqual([
    { appid: 1, d: 50, best: 75, first: first.id, last: third.id, ended_at: null, price: 400, s: "jeu 1" }]);
  expect((await db.pool.query("SELECT first_seen_at FROM catalog_games")).rows[0].first_seen_at).toEqual(MONDAY);
});

test("un jeu absent du dernier relevé n'est plus en promo ; sa fin confirmée est enregistrée", async () => {
  await save(MONDAY, [entry(5), entry(6), entry(7)]);
  await save(TUESDAY, [entry(7)], [5]);
  expect((await loadOnSale(db.pool, "FR", "2026-11-30")).map((e) => e.deal.appid)).toEqual([7]);
  const rows = await games();
  expect(rows.find((g) => g.appid === 5)!.ended_at).toEqual(TUESDAY);
  expect(rows.find((g) => g.appid === 6)!.ended_at).toBeNull();
});

test("un jeu qui revient dans la semaine n'est plus terminé", async () => {
  await save(MONDAY, [entry(5)]);
  await save(TUESDAY, [entry(7)], [5]);
  await save(new Date("2026-12-02T04:00:00Z"), [entry(5), entry(7)]);
  expect((await loadOnSale(db.pool, "FR", "2026-11-30")).map((e) => e.deal.appid).sort()).toEqual([5, 7]);
  expect((await games()).find((g) => g.appid === 5)!.ended_at).toBeNull();
});

test("ce qui n'est pas un jeu n'est pas enregistré", async () => {
  await save(MONDAY, [entry(1), entry(2, { isGame: false })]);
  expect((await games()).map((g) => g.appid)).toEqual([1]);
  expect((await db.pool.query("SELECT appid FROM game_infos")).rows).toEqual([{ appid: 1 }]);
});

test("deux pays et deux semaines ont chacun leur catalogue", async () => {
  await save(MONDAY, [entry(1)], [], "FR");
  await save(MONDAY, [entry(2)], [], "US");
  await save(NEXT_WEEK, [entry(3)], [], "FR");
  expect((await loadOnSale(db.pool, "FR", "2026-11-30")).map((e) => e.deal.appid)).toEqual([1]);
  expect((await loadOnSale(db.pool, "US", "2026-11-30")).map((e) => e.deal.appid)).toEqual([2]);
  expect((await loadOnSale(db.pool, "FR", "2026-12-07")).map((e) => e.deal.appid)).toEqual([3]);
  expect(await lastRun(db.pool, "FR")).toMatchObject({ weekStart: "2026-12-07", collectedAt: NEXT_WEEK });
  expect(await lastRun(db.pool, "US")).toMatchObject({ weekStart: "2026-11-30" });
});

test("lastRun : rien tant qu'aucun relevé n'existe", async () => {
  expect(await lastRun(db.pool, "FR")).toBeNull();
});

test("un appid répété dans la liste ne fait pas échouer l'écriture", async () => {
  await save(MONDAY, [entry(1, { discountPct: 60 }), entry(1, { discountPct: 70 })]);
  expect((await games()).map((g) => [g.appid, g.d])).toEqual([[1, 70]]);
});

test("une erreur au milieu de l'écriture n'écrit rien", async () => {
  const bad = entry(2);
  const broken = { ...bad, deal: { ...bad.deal, name: "Jeu\u0000cassé" } };
  await expect(save(MONDAY, [entry(1), broken])).rejects.toThrow();
  for (const table of ["catalog_runs", "catalog_games", "game_infos"]) {
    expect([table, (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n]).toEqual([table, 0]);
  }
});

test("le nom de recherche est le nom sans casse ni accents", async () => {
  const e = entry(1);
  await save(MONDAY, [{ ...e, deal: { ...e.deal, name: "Épée d'Éden" } }]);
  expect((await games())[0]!.s).toBe("epee d'eden");
});

test("les infos d'un jeu : manquantes, enregistrées, relues", async () => {
  await saveInfos(db.pool, [info(10, { tagIds: [1, 2], reviewPercent: 90, reviewCount: 5, imageUrl: "https://i/10.jpg" }), info(11)], MONDAY);
  expect(await missingInfos(db.pool, [10, 11, 12, 12])).toEqual([12]);
  const loaded = await loadInfos(db.pool, [10, 12]);
  expect([...loaded.keys()]).toEqual([10]);
  expect(loaded.get(10)).toEqual({ appid: 10, tagIds: [1, 2], reviewPercent: 90, reviewCount: 5, imageUrl: "https://i/10.jpg", isGame: true });
  await saveInfos(db.pool, [info(10, { reviewPercent: 40 })], TUESDAY);
  expect((await loadInfos(db.pool, [10])).get(10)!.reviewPercent).toBe(40);
});

test("sans appid, rien n'est demandé", async () => {
  expect(await missingInfos(db.pool, [])).toEqual([]);
  expect((await loadInfos(db.pool, [])).size).toBe(0);
});
