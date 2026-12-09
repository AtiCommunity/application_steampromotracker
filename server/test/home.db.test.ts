import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const collection = (account: number, week: string) => db.pool.query(
  `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
   VALUES ($1, '2026-12-01T04:00:00Z', $2, 'FR', '2026-11-30T00:00:00Z', false, true)`, [account, week]);

test("sans session, 401 comme /api/me", async () => {
  const { app } = await testApp(db.pool);
  const response = await app.inject({ url: "/api/home" });
  expect([response.statusCode, response.json()]).toEqual([401, { error: "not_signed_in" }]);
});

test("rend le profil, les semaines et la semaine la plus récente, identiques aux trois routes", async () => {
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, "2026-11-23", "2026-11-23T10:00:00Z", [1]);
  await seedCatalogRun(db.pool, "2026-11-30", "2026-11-30T10:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-11-23");
  await collection(me.id, "2026-11-30");
  await db.pool.query("UPDATE accounts SET min_discount = 50 WHERE id = $1", [me.id]);
  const { app } = await testApp(db.pool);
  const get = async (url: string) => (await app.inject({ url, cookies: me.cookies })).json();

  const home = await get("/api/home");
  expect(home).toEqual({
    profile: await get("/api/me"),
    weeks: await get("/api/weeks"),
    week: await get("/api/weeks/2026-11-30"),
  });
  expect(home.week.weekStart).toBe("2026-11-30");
  expect(home.profile.minDiscount).toBe(50);
});

test("un compte sans aucune liste : semaine nulle", async () => {
  const me = await seedUser(db.pool, "1");
  const { app } = await testApp(db.pool);
  const home = (await app.inject({ url: "/api/home", cookies: me.cookies })).json();
  expect(home.week).toBeNull();
  expect(home.weeks.weeks).toEqual([]);
  expect(home.profile.steamid).toBe("1");
});
