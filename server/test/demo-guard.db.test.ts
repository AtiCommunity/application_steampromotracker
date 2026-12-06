import { afterAll, beforeAll, expect, test } from "vitest";
import type pg from "pg";
import { ConfigError } from "../src/config.ts";
import { checkDemoMarker } from "../src/demo/guard.ts";
import { testDb } from "./helpers/db.ts";

let pool: pg.Pool;
let close: () => Promise<void>;
beforeAll(async () => { ({ pool, close } = await testDb()); });
afterAll(() => close());

test("base vide : le mode démo la marque, puis le marqueur interdit de démarrer sans démo", async () => {
  await checkDemoMarker(pool, true);
  await checkDemoMarker(pool, true);
  await expect(checkDemoMarker(pool, false)).rejects.toThrow(ConfigError);
  await pool.query("DELETE FROM settings WHERE name = 'demo-data'");
  await expect(checkDemoMarker(pool, false)).resolves.toBeUndefined();
});

test("base contenant déjà de vrais relevés : le mode démo refuse de démarrer", async () => {
  await pool.query("INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ('FR', '2026-11-30', now())");
  await expect(checkDemoMarker(pool, true)).rejects.toThrow(/recréez le volume/);
});
