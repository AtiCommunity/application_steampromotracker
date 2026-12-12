import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, tags, game_names, used_languages CASCADE");
});

const WEEK = "2026-11-30";
const AT = "2026-11-30T10:00:00Z";
const home = async (query = "", now = new Date(AT)) => {
  const { app } = await testApp(db.pool, { now: () => now });
  const response = await app.inject({ url: `/api/public/home${query}` });
  return { response, status: response.statusCode, body: response.json() };
};
const ids = (games: { appid: number }[]) => games.map((g) => g.appid);

test("renvoie Grosses remises, Mieux notés et Nouveautés de la dernière semaine du pays", async () => {
  await seedCatalogRun(db.pool, "2026-11-23", AT, [50]);
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3], { each: (appid) => ({ reviewCount: 500, discount: 50 + appid * 10 }) });
  const { status, body } = await home("?country=FR&locale=fr");
  expect(status).toBe(200);
  expect(body.weekStart).toBe(WEEK);
  expect(body.country).toBe("FR");
  expect(Object.keys(body.leads).sort()).toEqual(["discounts", "ending", "news", "topRated"]);
  expect(ids(body.leads.discounts)).toEqual([3, 2, 1]);
});

test("applique 50 % de remise minimale et ne montre aucun jeu adulte", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3], {
    each: (appid) => ({ reviewCount: 500, discount: appid === 1 ? 30 : 60, tagIds: appid === 3 ? [12095] : [] }),
  });
  const { body } = await home();
  expect(ids(body.leads.discounts)).toEqual([2]);
});

test("un pays sans catalogue retombe sur FR, puis sur US ; countries ne liste que les pays relevés", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1], { country: "FR", each: () => ({ reviewCount: 500 }) });
  await seedCatalogRun(db.pool, WEEK, AT, [2], { country: "US", each: () => ({ reviewCount: 500 }) });
  const jp = (await home("?country=JP")).body;
  expect([jp.country, ids(jp.leads.discounts), jp.countries]).toEqual(["FR", [1], ["FR", "US"]]);
  await db.pool.query("TRUNCATE catalog_games, catalog_runs CASCADE");
  await seedCatalogRun(db.pool, WEEK, AT, [2], { country: "US", each: () => ({ reviewCount: 500 }) });
  const only = (await home("?country=JP")).body;
  expect([only.country, ids(only.leads.discounts)]).toEqual(["US", [2]]);
});

test("sans aucun catalogue : semaine nulle et rubriques vides", async () => {
  const { status, body } = await home();
  expect(status).toBe(200);
  expect(body).toMatchObject({ weekStart: null, countries: [], leads: { discounts: [], topRated: [], news: [], ending: [] } });
});

test("refuse un pays ou une langue inconnus", async () => {
  expect((await home("?country=ZZ")).status).toBe(400);
  expect((await home("?locale=xx")).status).toBe(400);
});

test("deux pays et deux langues ne se mélangent pas", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1], { country: "FR", each: () => ({ reviewCount: 500 }) });
  await seedCatalogRun(db.pool, WEEK, AT, [2], { country: "US", each: () => ({ reviewCount: 500 }) });
  const { app } = await testApp(db.pool);
  const read = async (q: string) => (await app.inject({ url: `/api/public/home${q}` })).json();
  expect(ids((await read("?country=FR&locale=fr")).leads.discounts)).toEqual([1]);
  expect(ids((await read("?country=US&locale=fr")).leads.discounts)).toEqual([2]);
  expect((await read("?country=US&locale=en")).locale).toBe("en");
  expect((await read("?country=US&locale=fr")).locale).toBe("fr");
});

test("la réponse n'a pas de cookie, ne dépend pas du compte et se garde 5 minutes", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1], { each: () => ({ reviewCount: 500 }) });
  const me = await seedUser(db.pool, "1");
  const { app } = await testApp(db.pool);
  const anonymous = await app.inject({ url: "/api/public/home" });
  const signed = await app.inject({ url: "/api/public/home", cookies: me.cookies });
  expect(anonymous.headers["set-cookie"]).toBeUndefined();
  expect(anonymous.headers["cache-control"]).toBe("public, max-age=300");
  expect(signed.json()).toEqual(anonymous.json());
});

test("limite à 60 lectures par minute et par adresse", async () => {
  const { app } = await testApp(db.pool);
  const codes: number[] = [];
  for (let i = 0; i < 62; i++) codes.push((await app.inject({ url: "/api/public/home" })).statusCode);
  expect(codes.filter((c) => c === 429).length).toBe(2);
});

const read = async (url: string, cookies?: Record<string, string>) => {
  const { app } = await testApp(db.pool, { now: () => new Date(AT) });
  const response = await app.inject({ url, cookies });
  return { response, status: response.statusCode, body: response.json() };
};

test("Tout : le catalogue entier de la dernière semaine, trié par remise, sans filtre de remise minimale", async () => {
  await seedCatalogRun(db.pool, "2026-11-23", AT, [50]);
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3], { each: (appid) => ({ discount: appid * 10 }) });
  const { status, body, response } = await read("/api/public/games?country=FR");
  expect(status).toBe(200);
  expect(body.total).toBe(3);
  expect(ids(body.games)).toEqual([3, 2, 1]);
  expect(response.headers["set-cookie"]).toBeUndefined();
  expect(response.headers["cache-control"]).toBe("public, max-age=300");
});

test("Tout : tris, recherche, lettre, étiquettes, prix et pages comme pour un compte", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3], {
    each: (appid) => ({ name: appid === 1 ? "Alpha" : `Zeta ${appid}`, finalCents: appid * 100, tagIds: appid === 2 ? [19] : [] }),
  });
  expect(ids((await read("/api/public/games?sort=price&dir=desc")).body.games)).toEqual([3, 2, 1]);
  expect(ids((await read("/api/public/games?sort=name")).body.games)).toEqual([1, 2, 3]);
  expect(ids((await read("/api/public/games?search=zeta")).body.games)).toEqual([2, 3]);
  expect(ids((await read("/api/public/games?letter=A")).body.games)).toEqual([1]);
  expect(ids((await read("/api/public/games?tags=19")).body.games)).toEqual([2]);
  expect(ids((await read("/api/public/games?maxPrice=200&sort=name")).body.games)).toEqual([1, 2]);
  expect(ids((await read("/api/public/games?sort=name&offset=2")).body.games)).toEqual([3]);
});

test("Tout : jamais de contenu adulte, ni de tri ou de catégorie qui demandent un compte", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2], { each: (appid) => ({ tagIds: appid === 2 ? [12095] : [] }) });
  expect(ids((await read("/api/public/games")).body.games)).toEqual([1]);
  for (const q of ["sort=recommended", "category=forYou", "category=gifts", "category=followed", "category=wishlist",
    "category=ZZ", "country=ZZ", "locale=xx", "offset=-1", "tags=1,2,3,4", "maxPrice=0"]) {
    expect((await read(`/api/public/games?${q}`)).status, q).toBe(400);
  }
});

test("Tout : un pays sans catalogue retombe sur FR, et le résultat ne dépend pas du compte", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1], { country: "FR" });
  const me = await seedUser(db.pool, "1");
  const anonymous = await read("/api/public/games?country=JP");
  expect(ids(anonymous.body.games)).toEqual([1]);
  expect((await read("/api/public/games?country=JP", me.cookies)).body).toEqual(anonymous.body);
});

test("Tout : sans catalogue, une liste vide", async () => {
  expect((await read("/api/public/games")).body).toEqual({ total: 0, games: [] });
});

test("étiquettes du visiteur : les plus présentes du catalogue visible, sans adulte", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2], { each: (appid) => ({ tagIds: appid === 2 ? [19, 12095] : [19] }) });
  await db.pool.query("INSERT INTO tags (language, id, name, read_at) VALUES ('french', 19, 'Action', now()), ('french', 12095, 'Adulte', now())");
  const { status, body } = await read("/api/public/tags");
  expect(status).toBe(200);
  expect(body.tags).toEqual([{ id: 19, name: "Action", count: 1 }]);
});

test("Tout : 60 lectures par minute et par adresse", async () => {
  const { app } = await testApp(db.pool);
  const codes: number[] = [];
  for (let i = 0; i < 62; i++) codes.push((await app.inject({ url: "/api/public/games" })).statusCode);
  expect(codes.filter((c) => c === 429).length).toBe(2);
});

test("Historique : les semaines relevées du pays, de la plus récente à la plus ancienne, sans les jeux adultes", async () => {
  await seedCatalogRun(db.pool, "2026-11-23", AT, [1, 2], { each: (appid) => ({ tagIds: appid === 2 ? [12095] : [] }) });
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2, 3]);
  await seedCatalogRun(db.pool, "2026-11-30", AT, [9], { country: "US" });
  const { status, body, response } = await read("/api/public/weeks?country=FR");
  expect(status).toBe(200);
  expect(body.weeks).toEqual([{ weekStart: WEEK, count: 2 }, { weekStart: "2026-11-23", count: 1 }]);
  expect(body.country).toBe("FR");
  expect(response.headers["set-cookie"]).toBeUndefined();
  // Un pays sans relevé retombe sur FR ; sans aucun relevé, la liste est vide.
  expect((await read("/api/public/weeks?country=JP")).body.country).toBe("FR");
  await db.pool.query("TRUNCATE catalog_games, catalog_runs CASCADE");
  expect((await read("/api/public/weeks")).body).toMatchObject({ weeks: [], countries: [] });
});

test("une semaine passée : l'aperçu, Tout et les étiquettes la lisent ; une semaine inconnue ou mal formée est refusée", async () => {
  await seedCatalogRun(db.pool, "2026-11-23", AT, [1], { each: () => ({ reviewCount: 500, tagIds: [19] }) });
  await seedCatalogRun(db.pool, WEEK, AT, [2], { each: () => ({ reviewCount: 500 }) });
  await db.pool.query("INSERT INTO tags (language, id, name, read_at) VALUES ('french', 19, 'Action', now())");
  const past = (await read("/api/public/home?week=2026-11-23")).body;
  expect([past.weekStart, ids(past.leads.discounts)]).toEqual(["2026-11-23", [1]]);
  expect(ids((await read("/api/public/games?week=2026-11-23")).body.games)).toEqual([1]);
  expect((await read("/api/public/tags?week=2026-11-23")).body.tags).toEqual([{ id: 19, name: "Action", count: 1 }]);
  for (const route of ["home", "games", "tags"]) {
    expect((await read(`/api/public/${route}?week=2026-11-16`)).status, route).toBe(404);
    expect((await read(`/api/public/${route}?week=2026-11-24`)).status, route).toBe(400);
    expect((await read(`/api/public/${route}?week=demain`)).status, route).toBe(400);
  }
});

test("historique de prix d'un jeu : les semaines du pays, sans compte", async () => {
  await seedCatalogRun(db.pool, "2026-11-23", AT, [1], { discount: 40, each: () => ({ finalCents: 600 }) });
  await seedCatalogRun(db.pool, WEEK, AT, [1], { discount: 70, each: () => ({ finalCents: 300 }) });
  const { status, body, response } = await read("/api/public/games/1/history?country=FR");
  expect(status).toBe(200);
  expect(body.points.map((p: { weekStart: string }) => p.weekStart)).toEqual(["2026-11-23", WEEK]);
  expect([body.lowestCents, body.lowestWeek, body.sinceWeek]).toEqual([300, WEEK, "2026-11-23"]);
  expect(response.headers["set-cookie"]).toBeUndefined();
  expect((await read("/api/public/games/99/history")).status).toBe(404);
  expect((await read("/api/public/games/abc/history")).status).toBe(400);
  expect((await read("/api/public/games/1/history?country=ZZ")).status).toBe(400);
});

test("pays par défaut du visiteur : celui de son IP s'il est géré, sinon aucun, sans rien garder", async () => {
  for (const [found, expected] of [["US", "US"], ["jp", "JP"], ["ZZ", null], [null, null]] as const) {
    const { app } = await testApp(db.pool, { geo: { country: () => found } });
    const response = await app.inject({ url: "/api/public/geo" });
    expect([response.statusCode, response.json(), response.headers["cache-control"]]).toEqual([200, { country: expected }, "no-store"]);
  }
  const { app } = await testApp(db.pool);
  expect((await app.inject({ url: "/api/public/geo" })).json()).toEqual({ country: null });
});

test("un jeu s'affiche sous son nom dans la langue du lecteur, et garde le nom du catalogue sinon ; la langue est retenue", async () => {
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2], { each: () => ({ reviewCount: 500, discount: 70 }) });
  await db.pool.query("INSERT INTO game_names (appid, language, name, read_at) VALUES (1, 'german', 'Spiel Eins', now())");
  const names = (body: { leads: { discounts: { appid: number; name: string }[] } }) =>
    Object.fromEntries(body.leads.discounts.map((g) => [g.appid, g.name]));
  const de = names((await home("?country=FR&locale=de")).body);
  const fr = names((await home("?country=FR&locale=fr")).body);
  expect(de[1]).toBe("Spiel Eins");
  expect(de[2]).toBe(fr[2]);
  expect(fr[1]).not.toBe("Spiel Eins");
  const { rows } = await db.pool.query("SELECT language FROM used_languages ORDER BY language");
  expect(rows.map((r) => r.language)).toContain("german");
});
