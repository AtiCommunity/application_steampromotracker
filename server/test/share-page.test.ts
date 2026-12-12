import { expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";

const row = { name: "Hades", discount_pct: 70, final_cents: 749, original_cents: 2499, formatted_price: "7,49€",
  ends_at: new Date(Date.now() + 7 * 86_400_000), ended_at: null, image_url: "https://shared.akamai.steamstatic.com/a/h.jpg" };

function poolReturning(rows: unknown[], calls: unknown[][] = []) {
  return { query: async (_sql: string, params: unknown[]) => { calls.push(params); return { rows }; } } as never;
}

test("un lien de jeu reçoit les balises, lues dans le catalogue du pays et de la langue du lien", async () => {
  const calls: unknown[][] = [];
  const { app } = await testApp(poolReturning([row], calls));
  const res = await app.inject({ method: "GET", url: "/semaines/2026-11-30?jeu=1145360&pays=US&langue=en" });
  expect(res.statusCode).toBe(200);
  expect(res.headers["content-type"]).toContain("text/html");
  expect(res.body).toContain('property="og:title" content="Hades: -70%"');
  expect(calls[0]).toEqual(expect.arrayContaining(["US", 1145360]));
  await app.close();
});

test("sans paramètre : France ; sans jeu : page telle quelle, sans lecture de la base", async () => {
  const calls: unknown[][] = [];
  const { app } = await testApp(poolReturning([row], calls));
  await app.inject({ method: "GET", url: "/?jeu=620" });
  expect(calls[0]).toEqual(expect.arrayContaining(["FR", 620]));
  calls.length = 0;
  const plain = await app.inject({ method: "GET", url: "/" });
  expect(plain.statusCode).toBe(200);
  expect(plain.body).not.toContain("og:title");
  expect(calls).toHaveLength(0);
  await app.close();
});

test("jeu inconnu ou base en panne : la page est servie sans balises", async () => {
  for (const pool of [poolReturning([]), { query: async () => { throw new Error("panne"); } } as never]) {
    const { app } = await testApp(pool);
    const res = await app.inject({ method: "GET", url: "/historique?jeu=620" });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain("og:title");
    await app.close();
  }
});
