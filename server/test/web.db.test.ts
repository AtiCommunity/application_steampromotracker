import { afterAll, beforeAll, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { INDEX } from "./helpers/web-root.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

const get = async (url: string) => (await testApp(db.pool)).app.inject(url);

test.each(["/", "/historique", "/parametres", "/semaines/2026-11-30", "/?jeu=10", "/?inscription=1"])(
  "%s sert l'application", async (url) => {
    const response = await get(url);
    expect([response.statusCode, response.body]).toEqual([200, INDEX]);
    expect(response.headers["content-type"]).toContain("text/html");
  });

test.each(["/inconnu", "/api/inconnu", "/semaines", "/historique/x", "/app.js"])(
  "%s n'existe pas : 404 en JSON, sans repli sur l'application", async (url) => {
    const response = await get(url);
    expect([response.statusCode, response.json()]).toEqual([404, { error: "not_found" }]);
  });

test.each([
  ["/assets/app-abc.js", "public, max-age=31536000, immutable"],
  ["/", "no-cache"], ["/historique", "no-cache"], ["/sw.js", "no-cache"], ["/manifest.webmanifest", "no-cache"],
  ["/assets/absent.js", "no-cache"], ["/api/push/public-key", "no-store"], ["/api/me", "no-store"],
])("durée de copie de %s : %s", async (url, expected) => {
  expect((await get(url)).headers["cache-control"]).toBe(expected);
});

test("la politique de contenu est exactement celle prévue", async () => {
  const response = await get("/");
  expect(response.headers["content-security-policy"]).toBe(
    "default-src 'self'; img-src 'self' https://shared.akamai.steamstatic.com; "
    + "media-src 'self' blob: https://video.akamai.steamstatic.com; "
    + "connect-src 'self' https://video.akamai.steamstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
});

test.each(["/assets/../../package.json", "/assets/%2e%2e/%2e%2e/package.json", "/assets/..%2f..%2fpackage.json"])(
  "%s ne sort pas du dossier de l'application", async (url) => {
    const response = await get(url);
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.body).not.toContain('"name"');
  });
