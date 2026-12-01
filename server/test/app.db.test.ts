import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "../src/db/migrate.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

test("migrer deux fois ne change rien", async () => {
  await migrate(db.pool);
  const { rows } = await db.pool.query("SELECT name FROM schema_migrations");
  expect(rows.map((r) => r.name)).toEqual(["001_init.sql", "002_settings.sql", "003_categories.sql"]);
});

test("le seuil 49 est refusé par la base ; les identifiants sont des nombres", async () => {
  await expect(db.pool.query("INSERT INTO accounts (steamid, min_discount) VALUES ('1', 49)")).rejects.toThrow();
  const { rows } = await db.pool.query("INSERT INTO accounts (steamid) VALUES ('2') RETURNING id, country, min_discount, locale");
  expect([typeof rows[0].id, rows[0].country, rows[0].min_discount, rows[0].locale]).toEqual(["number", "FR", 50, "fr"]);
});

test("santé", async () => {
  const { app } = await testApp(db.pool);
  const response = await app.inject("/api/health");
  expect([response.statusCode, response.json()]).toEqual([200, { ok: true }]);
});

test("santé : base injoignable", async () => {
  const other = await testDb();
  const { app } = await testApp(other.pool);
  await other.pool.end();
  expect((await app.inject("/api/health")).statusCode).toBe(503);
  await other.close();
});

test.each(["/api/health?secret=SECRET", "/inconnu?secret=SECRET"])("les journaux n'ont jamais la chaîne de requête : %s", async (url) => {
  const { app, logs } = await testApp(db.pool);
  await app.inject(url);
  expect(logs.join("")).toContain(url.split("?")[0]);
  expect(logs.join("")).not.toContain("SECRET");
});

test("erreur interne : aucun détail, ni au client ni au journal", async () => {
  const { app, logs } = await testApp(db.pool);
  app.get("/api/panne", async () => { throw new TypeError("SECRET"); });
  const response = await app.inject("/api/panne");
  expect([response.statusCode, response.json()]).toEqual([500, { error: "internal" }]);
  expect(logs.join("")).toContain("TypeError");
  expect(logs.join("")).not.toContain("SECRET");
});
