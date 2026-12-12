import { afterAll, beforeAll, expect, test } from "vitest";
import { seedDemoStats } from "../src/demo/stats.ts";
import { overview } from "../src/stats/queries.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

test("stats fictives : graphiques remplis, sans notification, relance sans doublon", async () => {
  const now = new Date("2026-12-12T12:00:00Z");
  await seedDemoStats(db.pool, now);
  const first = (await db.pool.query("SELECT count(*)::int AS n FROM usage_visitors")).rows[0].n;
  await seedDemoStats(db.pool, now);
  expect((await db.pool.query("SELECT count(*)::int AS n FROM usage_visitors")).rows[0].n).toBe(first);
  const stats = await overview(db.pool, now, 30);
  expect(stats.daily.length).toBeGreaterThan(25);
  expect(stats.totals.accounts).toBeGreaterThan(20);
  expect(stats.totals.active7).toBeGreaterThan(0);
  expect(stats.countries.length).toBeGreaterThan(3);
  expect(stats.devices.map((d) => d.key).sort()).toEqual(["mobile", "pc"]);
  const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM accounts WHERE notify_follow OR notify_wishlist OR notify_taste OR notify_site");
  expect(rows[0].n).toBe(0);
  expect((await db.pool.query("SELECT count(*)::int AS n FROM push_subscriptions")).rows[0].n).toBe(0);
});
