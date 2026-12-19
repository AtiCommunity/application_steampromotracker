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

const WEEK = "2026-11-30";
type User = Awaited<ReturnType<typeof seedUser>>;

async function setup() {
  const { app, rescored } = await testApp(db.pool);
  const call = (who: User | null, method: "GET" | "PUT" | "DELETE", url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { origin: BASE }, cookies: who?.cookies ?? {},
      ...(payload === undefined ? {} : { payload: payload as object }) });
  const games = async (who: User, query = "category=all&sort=name") =>
    (await call(who, "GET", `/api/weeks/${WEEK}/games?${query}`)).json() as
      { total: number; games: { appid: number; followed: boolean }[] };
  return { call, games, rescored };
}
const ids = (body: { games: { appid: number }[] }) => body.games.map((g) => g.appid);

test("sans session, 401", async () => {
  const { call } = await setup();
  expect((await call(null, "PUT", "/api/games/1/mark", { mark: "hide" })).statusCode).toBe(401);
  expect((await call(null, "GET", "/api/marks")).statusCode).toBe(401);
});

test("PUT puis /games marque followed ; DELETE le retire, et il est idempotent", async () => {
  const { call, games } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2]);
  expect((await call(me, "PUT", "/api/games/1/mark", { mark: "follow" })).statusCode).toBe(204);
  expect((await games(me)).games.map((g) => [g.appid, g.followed])).toEqual([[1, true], [2, false]]);
  expect((await call(me, "DELETE", "/api/games/1/mark")).statusCode).toBe(204);
  expect((await call(me, "DELETE", "/api/games/1/mark")).statusCode).toBe(204);
  expect((await games(me)).games.map((g) => g.followed)).toEqual([false, false]);
});

test("PUT remplace une marque existante ; GET /api/marks les rend", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2]);
  await call(me, "PUT", "/api/games/1/mark", { mark: "follow" });
  await call(me, "PUT", "/api/games/2/mark", { mark: "follow" });
  await call(me, "PUT", "/api/games/2/mark", { mark: "hide" });
  expect((await call(me, "GET", "/api/marks")).json()).toEqual({
    follow: [{ appid: 1, name: "Jeu 1" }], hide: [{ appid: 2, name: "Jeu 2" }] });
});

test("appid inconnu du catalogue du pays du compte : 404 ; corps invalide : 400", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1]);
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [7], { country: "US" });
  expect((await call(me, "PUT", "/api/games/99/mark", { mark: "hide" })).statusCode).toBe(404);
  expect((await call(me, "PUT", "/api/games/7/mark", { mark: "hide" })).statusCode).toBe(404);
  for (const body of [{ mark: "x" }, {}, { mark: "hide", extra: 1 }]) {
    expect((await call(me, "PUT", "/api/games/1/mark", body)).statusCode).toBe(400);
  }
  expect((await call(me, "PUT", "/api/games/abc/mark", { mark: "hide" })).statusCode).toBe(400);
  expect((await call(me, "PUT", "/api/games/99999999999/mark", { mark: "hide" })).statusCode).toBe(400);
});

test("501e marque : 409 ; remplacer une marque existante reste permis", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", Array.from({ length: 501 }, (_, i) => i + 1));
  await db.pool.query(
    `INSERT INTO game_marks (account_id, appid, mark, name, created_at)
     SELECT $1, g, 'follow', 'x', now() FROM generate_series(1, 500) g`, [me.id]);
  expect((await call(me, "PUT", "/api/games/501/mark", { mark: "hide" })).statusCode).toBe(409);
  expect((await call(me, "PUT", "/api/games/1/mark", { mark: "hide" })).statusCode).toBe(204);
});

test("un jeu masqué disparaît de chaque catégorie, de la recherche, du total et de l'alphabet, pour ce compte seulement", async () => {
  const { call, games } = await setup();
  const [me, other] = [await seedUser(db.pool, "1"), await seedUser(db.pool, "2")];
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2, 3]);
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T11:00:00Z", [1, 2, 3, 4]);
  await db.pool.query("INSERT INTO account_scores SELECT $1, $2::date, g, 1 FROM generate_series(1, 4) g", [me.id, WEEK]);
  await call(me, "PUT", "/api/games/2/mark", { mark: "hide" });
  await call(me, "PUT", "/api/games/4/mark", { mark: "hide" });
  for (const category of ["forYou", "topRated", "discounts", "news", "all"]) {
    const mine = await games(me, `category=${category}&sort=name`);
    expect(ids(mine), category).not.toContain(2);
    expect(ids(mine), category).not.toContain(4);
    expect(mine.total, category).toBe(ids(mine).length);
  }
  expect(await games(me, "category=all&search=Jeu 2")).toEqual({ total: 0, games: [] });
  expect((await games(me, "category=all&letter=J")).total).toBe(2);
  expect(ids(await games(other))).toEqual([1, 2, 3, 4]);
  const week = (await call(me, "GET", `/api/weeks/${WEEK}`)).json();
  expect(week.total).toBe(2);
  expect(week.leads.news.map((g: { appid: number }) => g.appid)).not.toContain(4);
  const weeks = (await call(me, "GET", "/api/weeks"));
  expect(weeks.statusCode).toBe(200);
});

test("followed ne rend que les suivis en promo, du plus gros rabais au nom", async () => {
  const { call, games } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2, 3, 4], { each: (a) => ({ discount: a * 10 }) });
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T11:00:00Z", [1, 2, 4], { each: (a) => ({ discount: a * 10 }) });
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 3");
  for (const id of [1, 2, 3]) await call(me, "PUT", `/api/games/${id}/mark`, { mark: "follow" });
  await call(me, "PUT", "/api/games/4/mark", { mark: "hide" });
  const followed = await games(me, "category=followed");
  expect([followed.total, ids(followed)]).toEqual([2, [2, 1]]);
});

test("followed garde un jeu suivi même s'il est possédé ; « Tout » le montre aussi, les autres listes l'excluent", async () => {
  const { call, games } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2]);
  await db.pool.query("INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{\"appid\":1}]'::jsonb, now())", [me.id]);
  for (const id of [1, 2]) await call(me, "PUT", `/api/games/${id}/mark`, { mark: "follow" });
  expect(ids(await games(me, "category=followed"))).toEqual([1, 2]);
  expect(ids(await games(me, "category=all"))).toEqual([1, 2]);
  expect(ids(await games(me, "category=news"))).toEqual([2]);
  const week = (await call(me, "GET", `/api/weeks/${WEEK}`)).json();
  // L'accueil ne montre aucun jeu possédé dans ses rubriques : « Suivis » y est sans le jeu 1.
  expect(week.leads.followed.map((g: { appid: number }) => g.appid)).toEqual([2]);
});

test("un compte ne lit jamais les marques d'un autre ; supprimer le compte supprime ses marques", async () => {
  const { call } = await setup();
  const [me, other] = [await seedUser(db.pool, "1"), await seedUser(db.pool, "2")];
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1]);
  await call(me, "PUT", "/api/games/1/mark", { mark: "follow" });
  expect((await call(other, "GET", "/api/marks")).json()).toEqual({ follow: [], hide: [] });
  await call(other, "DELETE", "/api/games/1/mark");
  expect((await call(me, "GET", "/api/marks")).json().follow).toHaveLength(1);
  await db.pool.query("DELETE FROM accounts WHERE id = $1", [me.id]);
  expect((await db.pool.query("SELECT 1 FROM game_marks")).rowCount).toBe(0);
});

test("un ♥, un masquage et leur retrait relancent le recalcul de « Pour vous » du compte", async () => {
  const { call, rescored } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2]);
  await call(me, "PUT", "/api/games/1/mark", { mark: "follow" });
  await call(me, "PUT", "/api/games/2/mark", { mark: "hide" });
  await call(me, "DELETE", "/api/games/2/mark");
  expect(rescored).toHaveLength(3);
  expect(new Set(rescored).size).toBe(1);
});
