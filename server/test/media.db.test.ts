import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";
import { SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, game_media CASCADE");
  await seedCatalogRun(db.pool, "2026-11-30", "2026-11-30T10:00:00Z", [1, 2], { each: (id) => ({ tagIds: id === 2 ? [12095] : [] }) });
});

// Réponse inventée d'après la forme supposée.
const store = { appid: 1, success: 1, screenshots: { all_ages_screenshots: [{ filename: "steam/apps/1/ss.jpg" }] } };
function steam() {
  const state = { calls: 0, down: false };
  const http: JsonGetter = { async getJson() {
    state.calls++;
    if (state.down) throw new SteamUnavailable("panne");
    return { response: { store_items: [store] } };
  } };
  return { state, http };
}
async function get(url: string, over: Parameters<typeof testApp>[1], cookies = {}) {
  const { app } = await testApp(db.pool, over);
  return app.inject({ method: "GET", url, headers: { origin: BASE }, cookies });
}

test("sans session, 401 ; visiteur : lu sans compte", async () => {
  const { http } = steam();
  expect((await get("/api/games/1/media", { http })).statusCode).toBe(401);
  const res = await get("/api/public/games/1/media", { http });
  expect(res.statusCode).toBe(200);
  expect(res.json().screenshots).toHaveLength(1);
});

test("Steam n'est lu qu'une fois, puis la base répond", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  expect((await get("/api/games/1/media", { http }, me.cookies)).statusCode).toBe(200);
  expect((await get("/api/games/1/media", { http }, me.cookies)).statusCode).toBe(200);
  expect(state.calls).toBe(1);
});

test("une copie de plus de 7 jours est relue", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  await get("/api/games/1/media", { http }, me.cookies);
  await get("/api/games/1/media", { http, now: () => new Date(Date.now() + 8 * 24 * 3600_000) }, me.cookies);
  expect(state.calls).toBe(2);
});

test("jeu inconnu du catalogue : 404, Steam n'est pas appelé ; identifiant invalide : 400", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  expect((await get("/api/games/99/media", { http }, me.cookies)).statusCode).toBe(404);
  expect((await get("/api/games/abc/media", { http }, me.cookies)).statusCode).toBe(400);
  expect(state.calls).toBe(0);
});

test("jeu adulte : introuvable pour qui filtre, visible pour qui ne filtre pas ; toujours caché au visiteur", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  expect((await get("/api/games/2/media", { http }, me.cookies)).statusCode).toBe(404);
  expect((await get("/api/public/games/2/media", { http })).statusCode).toBe(404);
  expect(state.calls).toBe(0);
  await db.pool.query("UPDATE accounts SET hide_adult = false WHERE id = $1", [me.id]);
  expect((await get("/api/games/2/media", { http }, me.cookies)).statusCode).toBe(200);
});

test("Steam en panne : 502 sans copie, copie périmée sinon", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  state.down = true;
  expect((await get("/api/games/1/media", { http }, me.cookies)).statusCode).toBe(502);
  state.down = false;
  await get("/api/games/1/media", { http }, me.cookies);
  state.down = true;
  const late = await get("/api/games/1/media", { http, now: () => new Date(Date.now() + 9 * 24 * 3600_000) }, me.cookies);
  expect(late.statusCode).toBe(200);
  expect(late.json().screenshots).toHaveLength(1);
});

test("après un échec, Steam n'est pas rappelé pour ce jeu pendant 60 s, puis il l'est de nouveau", async () => {
  const me = await seedUser(db.pool, "1");
  const { http, state } = steam();
  state.down = true;
  let clock = Date.now();
  const { app } = await testApp(db.pool, { http, now: () => new Date(clock) });
  const read = () => app.inject({ method: "GET", url: "/api/games/1/media", headers: { origin: BASE }, cookies: me.cookies });
  expect((await read()).statusCode).toBe(502);
  expect(state.calls).toBe(1);
  // Même quand Steam est revenu, le délai tient : 502 sans appel.
  state.down = false;
  clock += 30_000;
  expect((await read()).statusCode).toBe(502);
  expect((await read()).statusCode).toBe(502);
  expect(state.calls).toBe(1);
  // Un autre jeu n'est pas concerné.
  expect((await app.inject({ method: "GET", url: "/api/games/2/media", headers: { origin: BASE }, cookies: me.cookies })).statusCode).toBe(404);
  clock += 31_000;
  expect((await read()).statusCode).toBe(200);
  expect(state.calls).toBe(2);
});
