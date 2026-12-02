import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

type User = Awaited<ReturnType<typeof seedUser>>;
async function get(who: User | null, url: string) {
  const { app } = await testApp(db.pool);
  return app.inject({ method: "GET", url, headers: { origin: BASE }, cookies: who?.cookies ?? {} });
}
const seedWeek = (week: string, finalCents: number, discount: number, options: { country?: string } = {}) =>
  seedCatalogRun(db.pool, week, `${week}T10:00:00Z`, [1], { ...options, discount, each: () => ({ finalCents }) });

test("sans session, 401", async () => {
  expect((await get(null, "/api/games/1/history")).statusCode).toBe(401);
});

test("trois semaines : trois points, du plus ancien au plus récent, et le minimum relevé", async () => {
  const me = await seedUser(db.pool, "1");
  await seedWeek("2026-11-30", 300, 70);
  await seedWeek("2026-11-16", 500, 50);
  await seedWeek("2026-11-23", 400, 60);
  const res = await get(me, "/api/games/1/history");
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({
    points: [
      { weekStart: "2026-11-16", discountPct: 50, bestDiscountPct: 50, finalCents: 500, originalCents: 1000 },
      { weekStart: "2026-11-23", discountPct: 60, bestDiscountPct: 60, finalCents: 400, originalCents: 1000 },
      { weekStart: "2026-11-30", discountPct: 70, bestDiscountPct: 70, finalCents: 300, originalCents: 1000 },
    ],
    lowestCents: 300, lowestWeek: "2026-11-30", sinceWeek: "2026-11-16" });
});

test("les semaines d'un autre pays sont ignorées", async () => {
  const me = await seedUser(db.pool, "1");
  await seedWeek("2026-11-30", 400, 60);
  await seedWeek("2026-11-23", 100, 90, { country: "US" });
  const body = (await get(me, "/api/games/1/history")).json();
  expect(body.points).toHaveLength(1);
  expect(body.lowestCents).toBe(400);
});

test("une seule semaine : lowestWeek et sinceWeek sont cette semaine", async () => {
  const me = await seedUser(db.pool, "1");
  await seedWeek("2026-11-30", 400, 60);
  const body = (await get(me, "/api/games/1/history")).json();
  expect(body).toMatchObject({ lowestCents: 400, lowestWeek: "2026-11-30", sinceWeek: "2026-11-30" });
});

test("26 semaines au plus : les plus récentes, et le minimum porte sur elles", async () => {
  const me = await seedUser(db.pool, "1");
  const start = Date.UTC(2026, 0, 5);
  for (let i = 0; i < 28; i++) {
    const week = new Date(start + i * 7 * 86_400_000).toISOString().slice(0, 10);
    await seedWeek(week, i === 0 ? 50 : 400 + i, 60);
  }
  const body = (await get(me, "/api/games/1/history")).json();
  expect(body.points).toHaveLength(26);
  expect(body.sinceWeek).toBe(body.points[0].weekStart);
  expect(body.lowestCents).toBe(402);
});

test("jeu inconnu : 404 ; appid non entier : 400", async () => {
  const me = await seedUser(db.pool, "1");
  await seedWeek("2026-11-30", 400, 60);
  expect((await get(me, "/api/games/2/history")).statusCode).toBe(404);
  expect((await get(me, "/api/games/abc/history")).statusCode).toBe(400);
  expect((await get(me, "/api/games/1.5/history")).statusCode).toBe(400);
});

test("un jeu masqué garde son historique", async () => {
  const me = await seedUser(db.pool, "1");
  await seedWeek("2026-11-30", 400, 60);
  const { app } = await testApp(db.pool);
  await app.inject({ method: "PUT", url: "/api/games/1/mark", headers: { origin: BASE }, cookies: me.cookies, payload: { mark: "hide" } });
  expect((await get(me, "/api/games/1/history")).statusCode).toBe(200);
});
