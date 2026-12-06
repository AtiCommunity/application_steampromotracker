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

test("démo : captures fictives et trailer servis par le serveur, rien hors de la plage", async () => {
  const { app } = await testApp(pool, { config: { ...testConfig(), demo: true } });
  const shot = await app.inject("/demo/shot/9000002-3.svg");
  expect(shot.statusCode).toBe(200);
  expect(shot.headers["content-type"]).toContain("image/svg+xml");
  expect(shot.body).toContain("capture fictive 3");
  for (const bad of ["/demo/shot/9000121-1.svg", "/demo/shot/9000002-0.svg", "/demo/shot/9000002-11.svg", "/demo/shot/1-1.svg"]) {
    expect((await app.inject(bad)).statusCode, bad).toBe(404);
  }
  const video = await app.inject("/demo/trailer.webm");
  expect(video.statusCode).toBe(200);
  expect(video.headers["content-type"]).toBe("video/webm");
  expect(video.rawPayload.length).toBeGreaterThan(1000);
  await app.close();
});
