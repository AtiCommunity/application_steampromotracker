import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { queueAlerts } from "../src/collect/alerts.ts";
import { CatalogCollector } from "../src/collect/catalog-collector.ts";
import { classifyAccount } from "../src/collect/classify.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { FakeSteamApi } from "./helpers/steam.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const WEEK = "2026-11-30";
const now = () => new Date("2026-12-01T10:00:00Z");
const queue = (id: number) => queueAlerts({ pool: db.pool, now }, id, WEEK);
const alerts = async (id: number) => (await db.pool.query(
  "SELECT appid, kind, discount_pct, name FROM alerts WHERE account_id = $1 ORDER BY kind, appid", [id])).rows;
const mark = (id: number, appid: number, m: "follow" | "hide") => db.pool.query(
  "INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, $2, $3, $4, now())", [id, appid, m, `Jeu ${appid}`]);
const score = (id: number, appid: number, value: number) => db.pool.query(
  "INSERT INTO account_scores (account_id, week_start, appid, score) VALUES ($1, $2, $3, $4)", [id, WEEK, appid, value]);

test("jeu suivi en promo : une alerte ; deux appels : toujours une", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2]);
  await mark(me.id, 1, "follow");
  expect(await queue(me.id)).toBe(1);
  expect(await queue(me.id)).toBe(0);
  expect(await alerts(me.id)).toEqual([{ appid: 1, kind: "follow", discount_pct: 60, name: "Jeu 1" }]);
});

test("la remise qui monte ensuite ne ré-alerte pas", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1]);
  await mark(me.id, 1, "follow");
  await queue(me.id);
  await db.pool.query("UPDATE catalog_games SET discount_pct = 90");
  expect(await queue(me.id)).toBe(0);
  expect((await alerts(me.id))[0].discount_pct).toBe(60);
});

test("jeu masqué : aucune alerte, quel que soit le type", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1]);
  await mark(me.id, 1, "hide");
  await db.pool.query("INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, '{1}', now())", [me.id]);
  expect(await queue(me.id)).toBe(0);
});

test("type désactivé : aucune alerte pour ce type", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2]);
  await mark(me.id, 1, "follow");
  await db.pool.query("INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, '{2}', now())", [me.id]);
  await db.pool.query("UPDATE accounts SET notify_follow = false");
  expect(await queue(me.id)).toBe(1);
  expect((await alerts(me.id)).map((a) => a.kind)).toEqual(["wishlist"]);
});

test("un jeu suivi et en envie : une alerte par type", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1]);
  await mark(me.id, 1, "follow");
  await db.pool.query("INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, '{1}', now())", [me.id]);
  expect(await queue(me.id)).toBe(2);
});

test("remise sous le minimum du compte : aucune alerte", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1]);
  await mark(me.id, 1, "follow");
  await db.pool.query("UPDATE accounts SET min_discount = 61");
  expect(await queue(me.id)).toBe(0);
});

test("promo finie : aucune alerte ; jeu possédé : alerte seulement s'il est suivi", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2]);
  await mark(me.id, 1, "follow");
  await mark(me.id, 2, "follow");
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 1");
  await db.pool.query(
    "INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{\"appid\":2}]'::jsonb, now())", [me.id]);
  expect(await queue(me.id)).toBe(1);
  expect((await alerts(me.id)).map((a) => [a.appid, a.kind])).toEqual([[2, "follow"]]);
});

test("jeu possédé en envie : aucune alerte", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [2]);
  await db.pool.query("UPDATE accounts SET notify_wishlist = true");
  await db.pool.query("INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, '{2}', now())", [me.id]);
  await db.pool.query(
    "INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{\"appid\":2}]'::jsonb, now())", [me.id]);
  expect(await queue(me.id)).toBe(0);
});

test("goûts : seulement parmi les 5 premiers de « Pour vous » et nouveaux au dernier relevé", async () => {
  const me = await seedUser(db.pool, "1");
  await db.pool.query("UPDATE accounts SET notify_taste = true");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T08:00:00Z", [1, 2]);
  // Au second relevé : 1 et 2 déjà vus, 3 à 9 nouveaux.
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // Meilleurs scores : 1 (ancien), puis 9, 8, 7, 6 ; 5, 4, 3, 2 en dessous.
  for (const [appid, value] of [[1, 99], [9, 90], [8, 80], [7, 70], [6, 60], [5, 50], [4, 40], [3, 30], [2, 20]] as const) {
    await score(me.id, appid, value);
  }
  expect(await queue(me.id)).toBe(4);
  expect((await alerts(me.id)).map((a) => a.appid)).toEqual([6, 7, 8, 9]);
  expect((await alerts(me.id)).every((a) => a.kind === "taste")).toBe(true);
});

test("goûts désactivés par défaut : aucune alerte", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T08:00:00Z", [1]);
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2]);
  await score(me.id, 2, 50);
  expect(await queue(me.id)).toBe(0);
});

test("alertes d'un compte : jamais celles d'un autre", async () => {
  const [a, b] = [await seedUser(db.pool, "1"), await seedUser(db.pool, "2")];
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1]);
  await mark(a.id, 1, "follow");
  await queue(b.id);
  expect(await alerts(b.id)).toEqual([]);
});

test("PATCH /api/me : les réglages se lisent ; notifyHour 24 est refusé", async () => {
  const { app } = await testApp(db.pool);
  const me = await seedUser(db.pool, "1");
  const patch = (payload: object) => app.inject({ method: "PATCH", url: "/api/me", headers: { origin: BASE }, cookies: me.cookies, payload });
  const ok = await patch({ notifyTaste: true, notifyFollow: false, notifyHour: 7 });
  expect(ok.json()).toMatchObject({ notifyFollow: false, notifyWishlist: true, notifyTaste: true, notifyHour: 7 });
  for (const bad of [{ notifyHour: 24 }, { notifyHour: -1 }, { notifyHour: 1.5 }, { notifyTaste: "oui" }]) {
    expect((await patch(bad)).statusCode).toBe(400);
  }
  expect((await patch({ notifyHour: 0 })).json()).toMatchObject({ notifyHour: 0 });
});

test("classement : prépare les alertes ; une panne d'alerte laisse le classement ok", async () => {
  const api = new FakeSteamApi([1, 2, 3]);
  const catalog = new CatalogCollector({ pool: db.pool, http: api, serverKey: "SERVEUR", now });
  const deps = { pool: db.pool, http: api, serverKey: "SERVEUR", encryptionKey: randomBytes(32), catalog, now };
  const me = await seedUser(db.pool, "76561197960287930");
  await mark(me.id, 1, "follow");
  expect((await classifyAccount(deps, me.id)).status).toBe("ok");
  expect((await alerts(me.id)).map((a) => [a.appid, a.kind])).toEqual([[1, "follow"]]);

  await db.pool.query("ALTER TABLE alerts RENAME TO alerts_off");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await classifyAccount(deps, me.id)).status).toBe("ok");
    expect(spy.mock.calls.flat().join(" ")).toContain("alertes du compte");
  } finally {
    spy.mockRestore();
    await db.pool.query("ALTER TABLE alerts_off RENAME TO alerts");
  }
  expect((await db.pool.query("SELECT 1 FROM collection_failures")).rowCount).toBe(0);
});

test("contenu adulte : aucune alerte tant que le filtre est actif, une alerte une fois coupé", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-12-01T09:00:00Z", [1, 2], { each: (appid) => ({ tagIds: appid === 1 ? [12095, 19] : [19] }) });
  await mark(me.id, 1, "follow");
  await mark(me.id, 2, "follow");
  expect(await queue(me.id)).toBe(1);
  expect((await alerts(me.id)).map((a) => a.appid)).toEqual([2]);
  await db.pool.query("UPDATE accounts SET hide_adult = false WHERE id = $1", [me.id]);
  expect(await queue(me.id)).toBe(1);
  expect((await alerts(me.id)).map((a) => a.appid)).toEqual([1, 2]);
});
