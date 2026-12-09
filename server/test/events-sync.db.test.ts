import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { LiveEvent } from "../src/events/hub.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

async function setup() {
  const { app, deps } = await testApp(db.pool);
  const a = await seedUser(db.pool, "76561198000000001");
  const b = await seedUser(db.pool, "76561198000000002");
  await seedCatalogRun(db.pool, "2026-11-30", "2026-12-01T05:00:00Z", [10, 20]);
  const listen = (accountId: number | null, originId?: string) => {
    const got: LiveEvent[] = [];
    deps.events.subscribe((e) => void got.push(e), accountId, { originId });
    return got;
  };
  const call = (who: typeof a, method: "PUT" | "DELETE" | "PATCH", url: string, payload?: object, liveId?: string) =>
    app.inject({ method, url, cookies: who.cookies,
      headers: { origin: BASE, ...(liveId ? { "x-live-id": liveId } : {}) }, ...(payload ? { payload } : {}) });
  return { call, listen, a, b };
}

test("un ♥ n'est pas renvoyé à la page d'origine mais arrive aux autres pages du compte", async () => {
  const { call, listen, a } = await setup();
  const origin = listen(a.id, "page-origine"); const other = listen(a.id, "autre-page-1");
  expect((await call(a, "PUT", "/api/games/10/mark", { mark: "follow" }, "page-origine")).statusCode).toBe(204);
  expect(origin).toEqual([]);
  expect(other).toEqual([{ type: "account", scope: "marks" }]);
  await call(a, "DELETE", "/api/games/10/mark", undefined, "page-origine");
  expect(other.length).toBe(2);
});

test("un PATCH /api/me publie le scope profile", async () => {
  const { call, listen, a } = await setup();
  const other = listen(a.id, "autre-page-1");
  await call(a, "PATCH", "/api/me", { locale: "en" });
  expect(other).toEqual([{ type: "account", scope: "profile" }]);
});

test("une marque d'un compte n'arrive pas à un autre compte ni à un visiteur", async () => {
  const { call, listen, a, b } = await setup();
  const theirs = listen(b.id, "page-b-0001"); const visitor = listen(null);
  await call(a, "PUT", "/api/games/10/mark", { mark: "follow" });
  expect(theirs).toEqual([]);
  expect(visitor).toEqual([]);
});

test("X-Live-Id invalide est ignoré : le signal part à tous les flux du compte", async () => {
  const { call, listen, a } = await setup();
  const mine = listen(a.id, "page-origine");
  await call(a, "PUT", "/api/games/10/mark", { mark: "hide" }, "pas valide !");
  expect(mine.length).toBe(1);
});

test("pas de signal quand l'écriture échoue", async () => {
  const { call, listen, a } = await setup();
  const mine = listen(a.id, "page-origine");
  expect((await call(a, "PUT", "/api/games/999/mark", { mark: "follow" })).statusCode).toBe(404);
  expect(mine).toEqual([]);
});
