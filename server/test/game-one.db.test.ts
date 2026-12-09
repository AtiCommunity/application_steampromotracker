import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, tags CASCADE");
});

const WEEK = "2026-11-30";
const AT = "2026-11-30T10:00:00Z";

async function setup() {
  const { app } = await testApp(db.pool, { now: () => new Date(AT) });
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3], {
    each: (appid) => ({ reviewCount: 500, discount: appid === 1 ? 20 : 60, tagIds: appid === 3 ? [12095] : [] }),
  });
  const me = await seedUser(db.pool, "76561198000000001");
  const mine = (appid: number | string) => app.inject({ url: `/api/weeks/${WEEK}/game/${appid}`, cookies: me.cookies, headers: { origin: BASE } });
  const pub = (appid: number | string, query = "") => app.inject({ url: `/api/public/game/${appid}${query}` });
  return { mine, pub, me };
}

test("compte : renvoie le jeu avec les règles de lecture du compte (adulte masqué compris)", async () => {
  const { mine } = await setup();
  const ok = await mine(2);
  expect(ok.statusCode).toBe(200);
  expect(ok.json()).toMatchObject({ appid: 2, discountPct: 60 });
  expect((await mine(3)).statusCode).toBe(404);
});

test("compte : 404 quand le jeu n'est plus listé (remise sous le filtre, jeu inconnu) et 400 si mal formé", async () => {
  const { mine, me } = await setup();
  await db.pool.query("UPDATE accounts SET min_discount = 50 WHERE id = $1", [me.id]);
  expect((await mine(1)).statusCode).toBe(404);
  expect((await mine(999)).statusCode).toBe(404);
  expect((await mine("abc")).statusCode).toBe(400);
});

test("compte : sans session, 401", async () => {
  const { app } = await testApp(db.pool);
  expect((await app.inject({ url: `/api/weeks/${WEEK}/game/1` })).statusCode).toBe(401);
});

test("visiteur : même chose sans compte", async () => {
  const { pub } = await setup();
  expect((await pub(2)).json()).toMatchObject({ appid: 2 });
  expect((await pub(3)).statusCode).toBe(404);
  expect((await pub(999)).statusCode).toBe(404);
  expect((await pub("x")).statusCode).toBe(400);
});
