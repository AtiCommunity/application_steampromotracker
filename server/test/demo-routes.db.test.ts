import { afterAll, beforeAll, expect, test } from "vitest";
import type pg from "pg";
import { testApp, testConfig } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let pool: pg.Pool;
let close: () => Promise<void>;
beforeAll(async () => { ({ pool, close } = await testDb()); });
afterAll(() => close());

test("démo : une couverture SVG par jeu fictif, rien hors de la plage", async () => {
  const { app } = await testApp(pool, { config: { ...testConfig(), demo: true } });
  const ok = await app.inject("/demo/cover/9000001.svg");
  expect(ok.statusCode).toBe(200);
  expect(ok.headers["content-type"]).toContain("image/svg+xml");
  expect(ok.body).toContain("Forgotten Kingdom");
  for (const bad of ["/demo/cover/9000121.svg", "/demo/cover/1.svg", "/demo/cover/9000001.png"]) {
    expect((await app.inject(bad)).statusCode, bad).toBe(404);
  }
  await app.close();
});

test("sans démo, la route n'existe pas", async () => {
  const { app } = await testApp(pool);
  expect((await app.inject("/demo/cover/9000001.svg")).statusCode).toBe(404);
  await app.close();
});
