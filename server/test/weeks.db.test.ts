import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

async function user(steamid: string) {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid])).rows[0].id;
  return { id: id as number, cookies: { [SESSION_COOKIE]: await createSession(db.pool, id, new Date()) } };
}

async function collection(
  account: number, collectedAt: string, week: string, appids: number[],
  options: { country?: string; stale?: boolean; price?: string } = {},
) {
  const { country = "FR", stale = false, price = "4,00€" } = options;
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, min_discount, library_read_at, library_stale)
     VALUES ($1, $2, $3, $4, 50, '2026-11-01T00:00:00Z', $5) RETURNING id`,
    [account, collectedAt, week, country, stale]);
  for (const [index, appid] of appids.entries()) {
    await db.pool.query(
      `INSERT INTO collection_games (collection_id, appid, rank, name, discount_pct, final_cents, original_cents,
         formatted_price, ends_at, image_url, review_percent, review_count, is_new)
       VALUES ($1, $2, $3, $4, 60, 400, 1000, $5, NULL, NULL, 90, 12, false)`,
      [rows[0].id, appid, index + 1, `Jeu ${appid}`, price]);
  }
}

async function get(url: string, cookies: Record<string, string> = {}) {
  const { app } = await testApp(db.pool);
  const response = await app.inject({ url, cookies });
  return { status: response.statusCode, body: response.json() };
}

test.skip("sans session : 401", async () => {
  expect((await get("/api/weeks")).status).toBe(401);
  expect((await get("/api/weeks/2026-11-30")).status).toBe(401);
});

test.skip("compte sans collecte : listes vides", async () => {
  const me = await user("1");
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 50, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
});

test.skip("semaines récentes d'abord, chaque jeu compté une fois ; échec et bibliothèque ancienne signalés", async () => {
  const me = await user("1");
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

test.skip("un jeu une seule fois, avec son dernier relevé ; dernière liste d'abord, puis les plus récents", async () => {
  const me = await user("1");
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3], { price: "9,00€" });
  await collection(me.id, "2026-12-01T04:00:00Z", "2026-11-30", [4], { country: "US", price: "$5.00" });
  await collection(me.id, "2026-12-02T04:00:00Z", "2026-11-30", [5, 2]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(body.games.map((g: { appid: number }) => g.appid)).toEqual([5, 2, 4, 1, 3]);
  expect(body.games[1]).toEqual({
    appid: 2, name: "Jeu 2", discountPct: 60, finalCents: 400, originalCents: 1000, formattedPrice: "4,00€",
    country: "FR", imageUrl: null, reviewPercent: 90, reviewCount: 12, isNew: false, endedAt: null, endsAt: null,
    collectedAt: "2026-12-02T04:00:00.000Z", storeUrl: "https://store.steampowered.com/app/2/",
    forYou: true, topRated: false, topDiscount: false,
  });
  expect(body.games[2]).toMatchObject({ country: "US", formattedPrice: "$5.00" });
});

test.skip("un compte ne voit jamais les données d'un autre", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await collection(other.id, "2026-12-01T04:00:00Z", "2026-11-30", [7]);
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, now(), 'internal')`, [other.id]);
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 50, lastSuccessAt: null, lastFailure: null, libraryWarning: null });
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body).toEqual({ weekStart: "2026-11-30", ranked: false, minDiscount: 50, hidden: 0, games: [] });
});

test.skip.each(["2026-12-01", "2026-11-3", "hier", "2026-13-01", "2026-02-30", "9999-99-99"])(
  "date refusée : %s", async (day) => {
    const me = await user("1");
    expect((await get(`/api/weeks/${day}`, me.cookies)).status).toBe(400);
  });

type Mark = { appid: number; forYou?: boolean; topRated?: boolean; topDiscount?: boolean; isNew?: boolean };

/** Une collecte classée, écrite ligne par ligne dans l'ordre donné. */
async function ranked(account: number, collectedAt: string, marks: Mark[], price = "4,00€") {
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, min_discount, library_read_at,
       library_stale, ranked) VALUES ($1, $2, '2026-11-30', 'FR', 50, $2, false, true) RETURNING id`,
    [account, collectedAt]);
  for (const [index, m] of marks.entries()) {
    await db.pool.query(
      `INSERT INTO collection_games (collection_id, appid, rank, name, discount_pct, final_cents, original_cents,
         formatted_price, ends_at, image_url, review_percent, review_count, is_new, for_you, top_rated, top_discount)
       VALUES ($1, $2, $3, 'Jeu', 60, 400, 1000, $4, NULL, NULL, 90, 12, $5, $6, $7, $8)`,
      [rows[0].id, m.appid, index + 1, price, m.isNew ?? false, m.forYou ?? true, m.topRated ?? false,
        m.topDiscount ?? false]);
  }
}
const order = (games: { appid: number }[]) => games.map((g) => g.appid);

test.skip("les marques s'acquièrent sur la semaine, le relevé reste le dernier", async () => {
  const me = await user("1");
  await ranked(me.id, "2026-11-30T04:00:00Z", [{ appid: 1, forYou: false, topRated: true, isNew: true }], "9,00€");
  await ranked(me.id, "2026-12-01T04:00:00Z", [{ appid: 1 }]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(body.ranked).toBe(true);
  expect(body.games).toMatchObject(
    [{ appid: 1, forYou: true, topRated: true, topDiscount: false, isNew: true, formattedPrice: "4,00€" }]);
});

test.skip("semaine mêlée : les jeux des anciennes collectes gardent leur place dans « Pour vous »", async () => {
  const me = await user("1");
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3]);
  await ranked(me.id, "2026-12-01T04:00:00Z", [{ appid: 2 }, { appid: 9, forYou: false, topDiscount: true }]);
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(body.ranked).toBe(true);
  expect(order(body.games)).toEqual([2, 1, 3, 9]);
  expect(body.games.map((g: { forYou: boolean }) => g.forYou)).toEqual([true, true, true, false]);
});

test.skip("un jeu repassé par un seul classement garde sa place « Pour vous »", async () => {
  const me = await user("1");
  await ranked(me.id, "2026-11-30T04:00:00Z", [{ appid: 1 }, { appid: 2 }]);
  await ranked(me.id, "2026-12-01T04:00:00Z",
    [{ appid: 3 }, { appid: 1, forYou: false, topRated: true }], "7,00€");
  const { body } = await get("/api/weeks/2026-11-30", me.cookies);
  expect(order(body.games)).toEqual([3, 1, 2]);
  expect(body.games[1]).toMatchObject({ forYou: true, topRated: true, formattedPrice: "7,00€" });
});

test.skip("semaine sans classement : annoncée comme telle", async () => {
  const me = await user("1");
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1]);
  expect((await get("/api/weeks/2026-11-30", me.cookies)).body.ranked).toBe(false);
});

async function threshold(account: number, value: number) {
  await db.pool.query("UPDATE accounts SET min_discount = $2 WHERE id = $1", [account, value]);
}
const discount = (appid: number, value: number, collectedAt: string) => db.pool.query(
  `UPDATE collection_games g SET discount_pct = $2 FROM collections c
   WHERE c.id = g.collection_id AND g.appid = $1 AND c.collected_at = $3`, [appid, value, collectedAt]);

test.skip("la remise minimale actuelle filtre les semaines déjà reçues, sans rien effacer", async () => {
  const me = await user("1");
  await collection(me.id, "2026-11-24T04:00:00Z", "2026-11-23", [4]);
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2, 3]);
  await discount(2, 80, "2026-11-30T04:00:00Z");
  await discount(3, 90, "2026-11-30T04:00:00Z");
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

test.skip("un jeu est jugé sur son dernier relevé de la semaine", async () => {
  const me = await user("1");
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1, 2]);
  await collection(me.id, "2026-12-01T04:00:00Z", "2026-11-30", [1, 2]);
  await discount(1, 90, "2026-11-30T04:00:00Z");
  await discount(2, 90, "2026-12-01T04:00:00Z");
  await threshold(me.id, 80);
  expect(order((await get("/api/weeks/2026-11-30", me.cookies)).body.games)).toEqual([2]);
  expect((await get("/api/weeks", me.cookies)).body.weeks).toEqual([{ weekStart: "2026-11-30", count: 1 }]);
});

test.skip("le seuil d'un autre compte ne change rien au mien", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await collection(me.id, "2026-11-30T04:00:00Z", "2026-11-30", [1]);
  await threshold(other.id, 100);
  expect(order((await get("/api/weeks/2026-11-30", me.cookies)).body.games)).toEqual([1]);
});
