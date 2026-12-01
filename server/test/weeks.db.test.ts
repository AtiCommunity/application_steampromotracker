import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedLibrary, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const user = (steamid: string, country = "FR") => seedUser(db.pool, steamid, country);
const catalogRun = (week: string, at: string, appids: number[], options: Parameters<typeof seedCatalogRun>[4] = {}) =>
  seedCatalogRun(db.pool, week, at, appids, options);

async function collection(
  account: number, collectedAt: string, week: string, appids: number[],
  options: { country?: string; stale?: boolean; taste?: boolean } = {},
) {
  const { country = "FR", stale = false, taste = true } = options;
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
     VALUES ($1, $2, $3, $4, '2026-11-01T00:00:00Z', $5, $6) RETURNING id`,
    [account, collectedAt, week, country, stale, taste]);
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
    .toEqual({ weeks: [], minDiscount: 1, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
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
    minDiscount: 1,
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
    country: "FR", imageUrl: null, reviewPercent: 90, reviewCount: 12, tags: [], isNew: false, endedAt: null, endsAt: null,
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
    .toEqual({ weeks: [], minDiscount: 1, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body)
    .toEqual({ weekStart: "2026-11-30", ranked: true, minDiscount: 1, hidden: 0, games: [], gifts: [], taste: true });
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
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
     VALUES ($1, $2, '2026-11-30', 'FR', $2, false, true) RETURNING id`, [account, collectedAt]);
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

const library = (account: number, appids: number[]) => seedLibrary(db.pool, account, appids);

test("gifts : jeux possédés en promo, filtrés par la remise minimale, du plus remisé au moins remisé puis par nom", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await threshold(me.id, 50);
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

test("la 61e lecture d'une minute pour une même session rend 429 ; une autre session n'est pas touchée", async () => {
  const [me, other] = [await user("1"), await user("2")];
  const { app } = await testApp(db.pool);
  const read = async (cookies: Record<string, string>, url = "/api/weeks") =>
    app.inject({ url, cookies });
  for (let i = 0; i < 60; i++) expect((await read(me.cookies)).statusCode).toBe(200);
  const refused = await read(me.cookies);
  expect([refused.statusCode, refused.json()]).toEqual([429, { error: "too_many_requests" }]);
  expect((await read(other.cookies)).statusCode).toBe(200);
  // Chaque route de lecture a sa propre limite.
  for (const url of ["/api/weeks/2026-11-30", "/api/weeks/2026-11-30/all"]) {
    for (let i = 0; i < 60; i++) expect((await read(me.cookies, url)).statusCode).toBe(200);
    expect((await read(me.cookies, url)).statusCode).toBe(429);
  }
});

test("la limite ne touche ni /api/health ni les fichiers de l'application", async () => {
  const { app } = await testApp(db.pool);
  for (let i = 0; i < 70; i++) {
    expect((await app.inject({ url: "/api/health" })).statusCode).toBe(200);
    expect((await app.inject({ url: "/" })).statusCode).toBe(200);
  }
});

test("`taste` est celui de la dernière collection de la semaine ; vrai sans collection", async () => {
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [1]);
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.taste).toBe(true);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1], { taste: true });
  await collection(me.id, "2026-12-01T04:00:00Z", "2026-11-30", [1], { taste: false });
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.taste).toBe(false);
  await collection(me.id, "2026-12-02T04:00:00Z", "2026-11-30", [1], { taste: true });
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.taste).toBe(true);
});

test("chaque jeu porte toutes ses étiquettes, dans l'ordre de Steam et la langue du compte", async () => {
  const [fr, en] = [await user("1"), await user("2")];
  await db.pool.query("UPDATE accounts SET locale = 'en' WHERE id = $1", [en.id]);
  await catalogRun("2026-11-30", "2026-12-01T04:00:00Z", [7, 8]);
  await db.pool.query("UPDATE game_infos SET tag_ids = '{3,99,1}' WHERE appid = 7");
  await db.pool.query(`INSERT INTO tags (language, id, name, read_at) VALUES
    ('french', 1, 'Action', now()), ('french', 3, 'Roguelike', now()),
    ('english', 1, 'Action', now()), ('english', 3, 'Roguelite', now())`);
  for (const account of [fr, en]) await collection(account.id, "2026-12-01T04:00:00Z", "2026-11-30", [7, 8]);
  const tagsOf = (body: { games: { appid: number; tags: string[] }[] }, appid: number) => body.games.find((g) => g.appid === appid)!.tags;
  const week = (await get("/api/weeks/2026-11-30", fr.cookies)).body;
  expect([tagsOf(week, 7), tagsOf(week, 8)]).toEqual([["Roguelike", "Action"], []]);
  expect(tagsOf((await get("/api/weeks/2026-11-30", en.cookies)).body, 7)).toEqual(["Roguelite", "Action"]);
  const all = (await get("/api/weeks/2026-11-30/all", fr.cookies)).body;
  expect(tagsOf(all, 7)).toEqual(["Roguelike", "Action"]);
  expect(JSON.stringify(week)).not.toContain("tagIds");
});
