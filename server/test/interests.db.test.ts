import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { recordTagFilter } from "../src/collect/desires-store.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedLibrary, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, tags CASCADE");
});

const WEEK = "2026-11-30";
type User = Awaited<ReturnType<typeof seedUser>>;

async function setup() {
  const { app, rescored } = await testApp(db.pool);
  const call = (who: User | null, method: "GET" | "PUT" | "DELETE", url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { origin: BASE }, cookies: who?.cookies ?? {},
      ...(payload === undefined ? {} : { payload: payload as object }) });
  return { call, rescored };
}

async function seedTags() {
  await db.pool.query(`INSERT INTO tags (language, id, name, read_at) VALUES
    ('french', 1, 'Action', now()), ('french', 2, 'Incrémental', now()), ('french', 3, 'Puzzle', now())`);
}

test("sans session, 401", async () => {
  const { call } = await setup();
  expect((await call(null, "GET", "/api/me/interests")).statusCode).toBe(401);
  expect((await call(null, "PUT", "/api/me/interests/1", { choice: "pin" })).statusCode).toBe(401);
});

test("épingler, retirer et rendre à la détection ; chaque choix relance le recalcul de « Pour vous »", async () => {
  const { call, rescored } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedTags();
  const pinned = await call(me, "PUT", "/api/me/interests/2", { choice: "pin" });
  expect(pinned.statusCode).toBe(200);
  expect(pinned.json().pinned).toEqual([{ tagId: 2, name: "Incrémental", weight: 1 }]);
  const dropped = await call(me, "PUT", "/api/me/interests/3", { choice: "drop" });
  expect(dropped.json().dropped.map((t: { tagId: number }) => t.tagId)).toEqual([3]);
  // Épinglée puis retirée : le dernier choix gagne.
  expect((await call(me, "PUT", "/api/me/interests/2", { choice: "drop" })).json().pinned).toEqual([]);
  const cleared = await call(me, "DELETE", "/api/me/interests/2");
  expect(cleared.json().dropped.map((t: { tagId: number }) => t.tagId)).toEqual([3]);
  expect(rescored.length).toBe(4);
});

test("étiquette inconnue : 404 ; identifiant invalide : 400 ; dix épinglées au plus", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await db.pool.query("INSERT INTO tags (language, id, name, read_at) SELECT 'french', g, 'T' || g, now() FROM generate_series(1, 12) g");
  expect((await call(me, "PUT", "/api/me/interests/999", { choice: "pin" })).statusCode).toBe(404);
  expect((await call(me, "PUT", "/api/me/interests/abc", { choice: "pin" })).statusCode).toBe(400);
  expect((await call(me, "PUT", "/api/me/interests/1", { choice: "love" })).statusCode).toBe(400);
  for (let t = 1; t <= 10; t++) expect((await call(me, "PUT", `/api/me/interests/${t}`, { choice: "pin" })).statusCode).toBe(200);
  expect((await call(me, "PUT", "/api/me/interests/11", { choice: "pin" })).statusCode).toBe(409);
  expect((await call(me, "PUT", "/api/me/interests/10", { choice: "pin" })).statusCode).toBe(200);
});

test("les étiquettes détectées viennent des jeux joués récemment, des ♥ et des filtres ; épinglées exclues", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedTags();
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2, 3, 4, 5, 6],
    { each: (appid) => ({ tagIds: appid === 1 ? [1] : appid === 2 ? [2] : [3 + 100] }) });
  // Le jeu 2 (« Incrémental ») est suivi : l'étiquette 2 ressort.
  await call(me, "PUT", "/api/games/2/mark", { mark: "follow" });
  await seedLibrary(db.pool, me.id, [1]);
  const first = (await call(me, "GET", "/api/me/interests")).json();
  expect(first.detected.map((t: { name: string }) => t.name)).toContain("Incrémental");
  await call(me, "PUT", "/api/me/interests/2", { choice: "pin" });
  const second = (await call(me, "GET", "/api/me/interests")).json();
  expect(second.detected.map((t: { name: string }) => t.name)).not.toContain("Incrémental");
  expect(second.pinned.map((t: { name: string }) => t.name)).toEqual(["Incrémental"]);
});

test("filtrer par étiquette dans « Tout » est noté, une fois par recherche et pas par page", async () => {
  const { call } = await setup();
  const me = await seedUser(db.pool, "1");
  await seedCatalogRun(db.pool, WEEK, "2026-11-30T10:00:00Z", [1, 2], { each: () => ({ tagIds: [2] }) });
  await call(me, "GET", `/api/weeks/${WEEK}/games?category=all&tags=2`);
  await call(me, "GET", `/api/weeks/${WEEK}/games?category=all&tags=2&offset=50`);
  const { rows } = await db.pool.query("SELECT tag_id, weight FROM account_interests WHERE account_id = $1", [me.id]);
  expect(rows).toEqual([{ tag_id: 2, weight: 1 }]);
});

test("recordTagFilter : le compte décroît avec le temps et reste à 40 étiquettes au plus", async () => {
  const me = await seedUser(db.pool, "1");
  const t0 = new Date("2026-12-01T00:00:00Z");
  await recordTagFilter(db.pool, me.id, [7], t0);
  await recordTagFilter(db.pool, me.id, [7], new Date(t0.getTime() + 14 * 86_400_000));
  const { rows } = await db.pool.query("SELECT weight FROM account_interests WHERE tag_id = 7");
  expect(rows[0].weight).toBeCloseTo(1.5, 5);
  for (let i = 0; i < 45; i++) await recordTagFilter(db.pool, me.id, [100 + i], new Date(t0.getTime() + (i + 1) * 1000 + 15 * 86_400_000));
  const { rows: [{ n }] } = await db.pool.query("SELECT count(*)::int AS n FROM account_interests WHERE account_id = $1", [me.id]);
  expect(n).toBe(40);
});
