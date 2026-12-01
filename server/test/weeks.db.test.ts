import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

async function user(steamid: string, country = "FR") {
  const id = (await db.pool.query(
    "INSERT INTO accounts (steamid, country) VALUES ($1, $2) RETURNING id", [steamid, country])).rows[0].id;
  return { id: id as number, cookies: { [SESSION_COOKIE]: await createSession(db.pool, id, new Date()) } };
}

/** Un relevé du catalogue, avec les jeux qu'il contient (première et dernière apparition : ce relevé). */
async function catalogRun(week: string, at: string, appids: number[], options: {
  country?: string; discount?: number; price?: string; reuse?: number[];
} = {}) {
  const { country = "FR", discount = 60, price = "4,00€" } = options;
  const { rows: [run] } = await db.pool.query(
    "INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ($1, $2, $3) RETURNING id", [country, week, at]);
  for (const appid of appids) {
    await db.pool.query(
      `INSERT INTO game_infos (appid, tag_ids, review_percent, review_count, image_url, is_game, read_at)
       VALUES ($1, '{}', 90, 12, NULL, true, $2) ON CONFLICT DO NOTHING`, [appid, at]);
    // Un jeu déjà relevé avant garde sa première apparition.
    await db.pool.query(
      `INSERT INTO catalog_games (country, week_start, appid, name, search_name, discount_pct, best_discount_pct,
         final_cents, original_cents, formatted_price, ends_at, first_run_id, last_run_id, first_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, 400, 1000, $7, NULL, $8, $8, $9)
       ON CONFLICT (country, week_start, appid) DO UPDATE SET last_run_id = $8, formatted_price = $7`,
      [country, week, appid, `Jeu ${appid}`, `jeu ${appid}`, discount, price, run.id, at]);
  }
  return run.id as number;
}

async function collection(
  account: number, collectedAt: string, week: string, appids: number[],
  options: { country?: string; stale?: boolean } = {},
) {
  const { country = "FR", stale = false } = options;
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale)
     VALUES ($1, $2, $3, $4, '2026-11-01T00:00:00Z', $5) RETURNING id`,
    [account, collectedAt, week, country, stale]);
  for (const [index, appid] of appids.entries()) {
    await db.pool.query(
      "INSERT INTO collection_games (collection_id, appid, rank, for_you, top_rated, top_discount) VALUES ($1, $2, $3, true, false, false)",
      [rows[0].id, appid, index + 1]);
  }
  return rows[0].id as number;
}

async function get(url: string, cookies: Record<string, string> = {}) {
  const { app } = await testApp(db.pool);
  const response = await app.inject({ url, cookies });
  return { status: response.statusCode, body: response.json() };
}
const order = (games: { appid: number }[]) => games.map((g) => g.appid);

test("sans session : 401", async () => {
  expect((await get("/api/weeks")).status).toBe(401);
  expect((await get("/api/weeks/2026-11-30")).status).toBe(401);
});

test("compte sans collecte : listes vides", async () => {
  const me = await user("1");
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 50, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
});

test("semaines récentes d'abord, chaque jeu compté une fois ; échec et bibliothèque ancienne signalés", async () => {
  const me = await user("1");
  await catalogRun("2026-11-23", "2026-11-24T04:00:00Z", [1]);
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-11-24T04:00:00Z", "2026-11-23", [1]);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2]);
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, '2026-11-30T03:00:00Z', 'internal')`, [me.id]);
  expect((await get("/api/weeks", me.cookies)).body.lastFailure).toBeNull();
  await collection(me.id, "2026-12-01T04:00:00Z", "2026-11-30", [2, 3], { stale: true });
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, '2026-12-02T04:00:00Z', 'steam_unavailable')`, [me.id]);
  expect((await get("/api/weeks", me.cookies)).body).toEqual({
    weeks: [{ weekStart: "2026-11-30", count: 3 }, { weekStart: "2026-11-23", count: 1 }],
    minDiscount: 50,
    lastSuccessAt: "2026-12-01T04:00:00.000Z",
    lastFailure: { at: "2026-12-02T04:00:00.000Z", reason: "steam_unavailable" },
    libraryWarning: { readAt: "2026-11-01T00:00:00.000Z" },
  });
});

test("un jeu une seule fois, avec son état au catalogue ; dernière liste d'abord, puis les plus récentes", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-12-02T04:00:00Z", [1, 2, 3, 5]);
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [4], { country: "US", price: "$5.00" });
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3]);
  await collection(me.id, "2026-12-01T04:00:00Z", "2026-11-30", [4], { country: "US" });
  await collection(me.id, "2026-12-02T04:00:00Z", "2026-11-30", [5, 2]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.games)).toEqual([5, 2, 4, 1, 3]);
  expect(body.games[1]).toEqual({
    appid: 2, name: "Jeu 2", discountPct: 60, finalCents: 400, originalCents: 1000, formattedPrice: "4,00€",
    country: "FR", imageUrl: null, reviewPercent: 90, reviewCount: 12, isNew: false, endedAt: null, endsAt: null,
    collectedAt: "2026-12-02T04:00:00.000Z", storeUrl: "https://store.steampowered.com/app/2/",
    forYou: true, topRated: false, topDiscount: false,
  });
  expect(body.games[2]).toMatchObject({ country: "US", formattedPrice: "$5.00" });
  expect(body).toMatchObject({ ranked: true, gifts: [] });
});

test("un compte ne voit jamais les données d'un autre", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [7]);
  await collection(other.id, "2026-12-01T04:00:00Z", "2026-11-30", [7]);
  await db.pool.query(`INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{"appid":7}]', now())`, [other.id]);
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, now(), 'internal')`, [other.id]);
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 50, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body)
    .toEqual({ weekStart: "2026-11-30", ranked: true, minDiscount: 50, hidden: 0, games: [], gifts: [] });
});

test.each(["2026-12-01", "2026-11-3", "hier", "2026-13-01", "2026-02-30", "9999-99-99"])(
  "date refusée : %s", async (day) => {
    const me = await user("1");
    expect((await get(`/api/weeks/${day}`, me.cookies)).status).toBe(400);
  });

type Mark = { appid: number; forYou?: boolean; topRated?: boolean; topDiscount?: boolean };

/** Une collecte classée, écrite ligne par ligne dans l'ordre donné. */
async function ranked(account: number, collectedAt: string, marks: Mark[]) {
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale)
     VALUES ($1, $2, '2026-11-30', 'FR', $2, false) RETURNING id`, [account, collectedAt]);
  for (const [index, m] of marks.entries()) {
    await db.pool.query(
      `INSERT INTO collection_games (collection_id, appid, rank, for_you, top_rated, top_discount)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [rows[0].id, m.appid, index + 1, m.forYou ?? true, m.topRated ?? false, m.topDiscount ?? false]);
  }
}

test("les marques s'acquièrent sur la semaine, l'état du jeu est celui du catalogue", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [1], { price: "4,00€" });
  await ranked(me.id, "2026-11-30T04:00:00Z", [{ appid: 1, forYou: false, topRated: true }]);
  await ranked(me.id, "2026-12-01T04:00:00Z", [{ appid: 1 }]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(body.games).toMatchObject([{ appid: 1, forYou: true, topRated: true, topDiscount: false, formattedPrice: "4,00€" }]);
});

test("semaine mêlée : les jeux des anciennes collectes gardent leur place dans « Pour vous »", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [1, 2, 3, 9]);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3]);
  await ranked(me.id, "2026-12-01T04:00:00Z", [{ appid: 2 }, { appid: 9, forYou: false, topDiscount: true }]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.games)).toEqual([2, 1, 3, 9]);
  expect(body.games.map((g: { forYou: boolean }) => g.forYou)).toEqual([true, true, true, false]);
});

test("un jeu repassé par un seul classement garde sa place « Pour vous »", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [1, 2, 3], { price: "7,00€" });
  await ranked(me.id, "2026-11-30T04:00:00Z", [{ appid: 1 }, { appid: 2 }]);
  await ranked(me.id, "2026-12-01T04:00:00Z", [{ appid: 3 }, { appid: 1, forYou: false, topRated: true }]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.games)).toEqual([3, 1, 2]);
  expect(body.games[1]).toMatchObject({ forYou: true, topRated: true, formattedPrice: "7,00€" });
});

async function threshold(account: number, value: number) {
  await db.pool.query("UPDATE accounts SET min_discount = $2 WHERE id = $1", [account, value]);
}
const discount = (appid: number, value: number, week = "2026-11-30") => db.pool.query(
  "UPDATE catalog_games SET discount_pct = $3 WHERE appid = $1 AND week_start = $2", [appid, week, value]);

test("la remise minimale actuelle filtre les semaines déjà reçues, sans rien effacer", async () => {
  const me = await user("1");
  await catalogRun("2026-11-23", "2026-11-24T04:00:00Z", [4]);
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-11-24T04:00:00Z", "2026-11-23", [4]);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3]);
  await discount(2, 80);
  await discount(3, 90);
  await threshold(me.id, 80);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  // À la limite, le jeu reste.
  expect(order(body.games)).toEqual([2, 3]);
  expect(body).toMatchObject({ minDiscount: 80, hidden: 1 });
  expect((await get("/api/weeks", me.cookies)).body).toMatchObject({ minDiscount: 80 });
  // L'historique garde la semaine dont tous les jeux sont masqués.
  expect((await get("/api/weeks", me.cookies)).body.weeks)
    .toEqual([{ weekStart: "2026-11-30", count: 2 }, { weekStart: "2026-11-23", count: 0 }]);
  expect((await get("/api/weeks/2026-11-23", me.cookies)).body).toMatchObject({ games: [], hidden: 1 });
  await threshold(me.id, 50);
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body).toMatchObject({ hidden: 0 });
  expect(order((await get("/api/weeks/2026-11-30", me.cookies)).body.games)).toEqual([1, 2, 3]);
});

test("le seuil d'un autre compte ne change rien au mien", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1]);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1]);
  await threshold(other.id, 100);
  expect(order((await get("/api/weeks/2026-11-30", me.cookies)).body.games)).toEqual([1]);
});

test("isNew : vrai seulement pour un jeu apparu au dernier relevé d'une semaine qui en a eu un avant", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-11-30T10:00:00Z", [1, 2]);
  await collection(me.id, "2026-11-30T10:00:00Z", "2026-11-30", [1, 2]);
  // Un seul relevé : rien n'est nouveau.
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.games.some((g: { isNew: boolean }) => g.isNew)).toBe(false);
  await catalogRun("2026-11-30", "2026-12-01T10:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-12-01T10:00:00Z", "2026-11-30", [1, 2, 3]);
  const second = (await get("/api/weeks/2026-11-30", me.cookies)).body.games;
  expect(second.filter((g: { isNew: boolean }) => g.isNew).map((g: { appid: number }) => g.appid)).toEqual([3]);
  // Un relevé plus récent sans le jeu 3 : il n'est plus apparu « au dernier ».
  await catalogRun("2026-11-30", "2026-12-02T10:00:00Z", [1, 2]);
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.games.some((g: { isNew: boolean }) => g.isNew)).toBe(false);
});

const library = (account: number, appids: number[]) => db.pool.query(
  `INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2::jsonb, now())
   ON CONFLICT (account_id) DO UPDATE SET games = EXCLUDED.games`,
  [account, JSON.stringify(appids.map((appid) => ({ appid, name: `Jeu ${appid}`, playtimeMinutes: 5 })))]);

test("gifts : jeux possédés en promo, filtrés par la remise minimale, du plus remisé au moins remisé puis par nom", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1, 2, 3, 4, 5]);
  await discount(1, 70);
  await discount(2, 90);
  await discount(3, 70);
  await discount(4, 40);
  await library(me.id, [1, 2, 3, 4, 99]);
  await library(other.id, [5]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.gifts)).toEqual([2, 1, 3]);
  expect(body.gifts[0]).toMatchObject({ appid: 2, discountPct: 90, forYou: false, country: "FR",
    storeUrl: "https://store.steampowered.com/app/2/" });
  expect(order((await get("/api/weeks/2026-11-30", other.cookies)).body.gifts)).toEqual([5]);
});

test("gifts : un compte sans bibliothèque enregistrée n'en a aucun", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1]);
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.gifts).toEqual([]);
});

test("un pays différent : le compte ne voit que le catalogue de son pays", async () => {
  const me = await user("1", "US");
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1, 2], { country: "FR" });
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [2], { country: "US", price: "$5.00" });
  await library(me.id, [1, 2]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.gifts)).toEqual([2]);
  expect(body.gifts[0]).toMatchObject({ country: "US", formattedPrice: "$5.00" });
});

test("gifts : un jeu dont la promo est finie n'est plus à offrir", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-11-30T04:00:00Z", [1, 2]);
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 1");
  await library(me.id, [1, 2]);
  expect(order((await get("/api/weeks/2026-11-30", me.cookies)).body.gifts)).toEqual([2]);
});
