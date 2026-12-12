import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { activeCountries, CatalogCollector } from "../src/collect/catalog-collector.ts";
import { lastRun } from "../src/catalog/store.ts";
import { LOCALES } from "../src/locales.ts";
import { SteamFormatError } from "../src/steam/errors.ts";
import { DEALS_URL, ITEMS_URL, TAGS_URL } from "../src/steam/requests.ts";
import { testDb } from "./helpers/db.ts";
import { FakeSteamApi } from "./helpers/steam.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, tags CASCADE"); });

const TUESDAY = new Date("2026-12-01T10:00:00Z");

function setup(appids: number[] = [1, 2, 3]) {
  const api = new FakeSteamApi(appids);
  const clock = { now: TUESDAY };
  const collector = new CatalogCollector({ pool: db.pool, http: api, serverKey: "SERVEUR", now: () => clock.now });
  const reads = () => api.calls.filter((c) => c.url === DEALS_URL).length;
  const rows = async () => (await db.pool.query(
    "SELECT appid, ended_at, last_run_id FROM catalog_games ORDER BY appid")).rows;
  return { api, clock, collector, reads, rows };
}

test("collecte une fois, puis rend le même relevé sans appeler Steam jusqu'au 5 h suivant", async () => {
  const { collector, clock, reads } = setup();
  const first = await collector.ensure("FR");
  expect(first).toMatchObject({ country: "FR", weekStart: "2026-11-30", collectedAt: TUESDAY });
  expect(await collector.ensure("FR")).toEqual(first);
  clock.now = new Date("2026-12-02T03:59:00Z");
  expect(await collector.ensure("FR")).toEqual(first);
  expect(reads()).toBe(1);
  clock.now = new Date("2026-12-02T04:00:00Z");
  const next = await collector.ensure("FR");
  expect([next.id > first.id, reads()]).toEqual([true, 2]);
});

test("un relevé est propre à son pays", async () => {
  const { collector, reads } = setup();
  await collector.ensure("FR");
  await collector.ensure("US");
  expect(reads()).toBe(2);
  expect((await lastRun(db.pool, "US"))?.country).toBe("US");
});

test("deux demandes simultanées ne font qu'une collecte", async () => {
  const { collector, reads } = setup();
  const [a, b] = await Promise.all([collector.ensure("FR"), collector.ensure("FR")]);
  expect([a.id, reads()]).toEqual([b.id, 1]);
});

test("Steam en panne : rien n'est écrit, la panne est rendue sans rappeler Steam pendant une heure, puis on réessaie", async () => {
  const { api, collector, clock, reads, rows } = setup();
  api.fail("catalog");
  await expect(collector.ensure("FR")).rejects.toThrow("panne simulée");
  expect(await rows()).toEqual([]);
  expect(await lastRun(db.pool, "FR")).toBeNull();
  clock.now = new Date(TUESDAY.getTime() + 30 * 60_000);
  api.failure = null;
  await expect(collector.ensure("FR")).rejects.toThrow("panne simulée");
  expect(reads()).toBe(1);
  clock.now = new Date(TUESDAY.getTime() + 61 * 60_000);
  expect((await collector.ensure("FR")).country).toBe("FR");
  expect(reads()).toBe(2);
});

test("une panne à la deuxième page n'écrit rien non plus", async () => {
  const { api, collector, rows } = setup([1, 2, 3]);
  api.pageSize = 2;
  api.fail("page2");
  await expect(collector.ensure("FR")).rejects.toThrow();
  expect(await rows()).toEqual([]);
});

test("un catalogue vide est une erreur de format, pas un relevé", async () => {
  const { collector, rows } = setup([]);
  await expect(collector.ensure("FR")).rejects.toBeInstanceOf(SteamFormatError);
  expect(await rows()).toEqual([]);
});

test("la fin d'une promo n'est vérifiée que pour les jeux de la semaine absents du nouveau catalogue", async () => {
  const { api, collector, clock, rows } = setup([1, 2, 3, 4]);
  await collector.ensure("FR");
  api.deals.delete(3);
  api.deals.delete(4);
  api.offers.set(3, "ended"); // Steam montre le prix sans remise ; 4 reste inconnu
  api.calls.length = 0;
  clock.now = new Date("2026-12-02T04:00:00Z");
  await collector.ensure("FR");
  const checks = api.calls.filter((c) => c.url === ITEMS_URL);
  expect(checks.map((c) => c.ids)).toEqual([[3, 4]]);
  const byApp = Object.fromEntries((await rows()).map((r) => [r.appid, r.ended_at]));
  expect([byApp[1], byApp[2], byApp[3] instanceof Date, byApp[4]]).toEqual([null, null, true, null]);
});

test("un jeu sorti du catalogue dont la fin prévue est passée est terminé, sauf si Steam montre encore la remise", async () => {
  const { api, collector, clock, rows } = setup([1, 2, 3, 4, 5]);
  await collector.ensure("FR");
  await db.pool.query("UPDATE catalog_games SET ends_at = '2026-12-02T03:00:00Z' WHERE appid IN (1, 2, 3)");
  await db.pool.query("UPDATE catalog_games SET ends_at = '2026-12-05T03:00:00Z' WHERE appid = 4");
  for (const appid of [2, 3, 4, 5]) api.deals.delete(appid);
  api.offers.set(3, "discounted"); // 2 : réponse inconnue, fin passée ; 4 : fin à venir ; 5 : sans date de fin
  clock.now = new Date("2026-12-02T04:00:00Z");
  await collector.ensure("FR");
  const byApp = Object.fromEntries((await rows()).map((r) => [r.appid, r.ended_at instanceof Date]));
  expect(byApp).toEqual({ 1: false, 2: true, 3: false, 4: false, 5: false });
});

test("rien à vérifier : aucun appel d'offres", async () => {
  const { api, collector, clock } = setup([1, 2]);
  await collector.ensure("FR");
  api.calls.length = 0;
  clock.now = new Date("2026-12-02T04:00:00Z");
  await collector.ensure("FR");
  expect(api.calls.filter((c) => c.url === ITEMS_URL)).toEqual([]);
});

test("pays à collecter : ceux des comptes actifs seulement", async () => {
  await db.pool.query("INSERT INTO accounts (steamid, country) VALUES ('1', 'FR'), ('2', 'FR'), ('3', 'US')");
  expect(await activeCountries(db.pool)).toEqual(["FR", "US"]);
  await db.pool.query("UPDATE accounts SET disabled_at = now() WHERE country = 'US'");
  expect(await activeCountries(db.pool)).toEqual(["FR"]);
  await db.pool.query("DELETE FROM accounts");
  expect(await activeCountries(db.pool)).toEqual([]);
});

const tagReads = (api: FakeSteamApi) => api.calls.filter((c) => c.url === TAGS_URL).length;

test("les noms d'étiquettes de chaque langue d'interface sont lus au relevé, puis au plus une fois par jour", async () => {
  const { api, clock, collector } = setup();
  await collector.ensure("FR");
  expect(tagReads(api)).toBe(LOCALES.length);
  const names = (await db.pool.query("SELECT language, id, name FROM tags WHERE id = 2 AND language IN ('english', 'french') ORDER BY language")).rows;
  expect(names).toEqual([{ language: "english", id: 2, name: "Étiquette 2 (en)" }, { language: "french", id: 2, name: "Étiquette 2" }]);
  clock.now = new Date("2026-12-01T20:00:00Z"); // nouveau relevé (après 5 h), mais moins de 24 h plus tard
  await db.pool.query("TRUNCATE catalog_runs CASCADE");
  await collector.ensure("US");
  expect(tagReads(api)).toBe(LOCALES.length);
  clock.now = new Date("2026-12-03T10:00:00Z");
  await collector.ensure("FR");
  expect(tagReads(api)).toBe(2 * LOCALES.length);
});

test("une panne de la table d'étiquettes n'empêche pas le relevé du catalogue", async () => {
  const { api, collector, rows } = setup();
  api.tagsDown = true;
  expect(await collector.ensure("FR")).toMatchObject({ country: "FR" });
  expect((await rows()).length).toBe(3);
  expect((await db.pool.query("SELECT 1 FROM tags")).rowCount).toBe(0);
});
