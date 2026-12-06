import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BASE, testApp, testConfig } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun } from "./helpers/week-data.ts";
import { demoMedia } from "../src/demo/media.ts";
import { NoSteam } from "../src/demo/no-steam.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE catalog_games, catalog_runs, game_infos, game_media CASCADE");
  await seedCatalogRun(db.pool, "2026-11-30", "2026-11-30T10:00:00Z", [9000001, 9000002, 9000006]);
});

test("les cas de la démo : sans média, captures seules, deux trailers, dix captures", () => {
  const kinds = new Map<string, number>();
  for (let appid = 9000001; appid <= 9000120; appid++) {
    const m = demoMedia(appid);
    const kind = `${m.trailers.length}t${m.screenshots.length}s`;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  for (const kind of ["0t0s", "0t3s", "1t4s", "2t4s", "1t10s"]) expect(kinds.has(kind), kind).toBe(true);
  expect(demoMedia(1)).toEqual({ trailers: [], screenshots: [] });
});

test("en démo, la route rend des médias fictifs sans jamais appeler Steam", async () => {
  const { app } = await testApp(db.pool, { config: { ...testConfig(), demo: true }, http: new NoSteam() });
  const res = await app.inject({ method: "GET", url: "/api/public/games/9000002/media", headers: { origin: BASE } });
  expect(res.statusCode).toBe(200);
  expect(res.json().screenshots.length).toBeGreaterThan(0);
  expect(res.json().screenshots[0].full).toMatch(/^\/demo\/shot\/9000002-1\.svg$/);
  await app.close();
});
