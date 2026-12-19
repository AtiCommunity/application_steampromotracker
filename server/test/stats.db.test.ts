import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { ADMIN_COOKIE, createAdminLink, redeemAdminLink } from "../src/stats/access.ts";
import { overview } from "../src/stats/queries.ts";
import { deviceOf, parisDay, purgeUsage, recordUsage, viewOf, type Seen } from "../src/stats/usage.ts";
import { BASE, testApp, testConfig } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, usage_daily, usage_visitors, usage_salts, usage_account_days, admin_links, admin_devices CASCADE");
});

const NOW = new Date("2026-12-12T10:00:00Z");
const seen = (over: Partial<Seen> = {}): Seen => ({ view: "home", status: 200, accountId: null, ip: "203.0.113.7",
  userAgent: "Mozilla/5.0 (iPhone) Mobile", acceptLanguage: "fr-FR", country: "FR", locale: "fr", ...over });

test("rubrique d'une route, appareil, jour de Paris", () => {
  expect(viewOf("/api/public/home", {})).toBe("home");
  expect(viewOf("/api/weeks/:weekStart/games", { category: "forYou" })).toBe("forYou");
  expect(viewOf("/api/weeks/:weekStart/games", {})).toBe("all");
  expect(viewOf("/api/me", {})).toBeNull();
  expect(deviceOf("Mozilla/5.0 (Linux; Android 14) Mobile")).toBe("mobile");
  expect(deviceOf("Mozilla/5.0 (X11; Linux x86_64)")).toBe("pc");
  expect(parisDay(new Date("2026-12-12T23:30:00Z"))).toBe("2026-12-13");
});

test("un visiteur compte une fois par jour ; aucune IP ni empreinte lisible n'est gardée", async () => {
  await recordUsage(db.pool, NOW, seen());
  await recordUsage(db.pool, NOW, seen({ view: "all" }));
  await recordUsage(db.pool, NOW, seen({ ip: "198.51.100.9", country: "US", locale: "en", userAgent: "Mozilla/5.0 (X11)" }));
  const o = await overview(db.pool, NOW, 30);
  expect(o.daily).toEqual([{ day: "2026-12-12", accounts: 0, visitors: 2 }]);
  expect(o.totals.visitors30).toBe(2);
  expect(o.views).toEqual([{ key: "home", hits: 2 }, { key: "all", hits: 1 }]);
  expect(o.viewsDaily).toEqual(expect.arrayContaining([{ day: "2026-12-12", key: "home", hits: 2 }, { day: "2026-12-12", key: "all", hits: 1 }]));
  expect(o.countries).toEqual(expect.arrayContaining([{ key: "FR", hits: 1 }, { key: "US", hits: 1 }]));
  expect(o.devices).toEqual(expect.arrayContaining([{ key: "mobile", hits: 1 }, { key: "pc", hits: 1 }]));
  const dump = JSON.stringify((await db.pool.query("SELECT * FROM usage_visitors")).rows) + JSON.stringify((await db.pool.query("SELECT * FROM usage_daily")).rows);
  expect(dump).not.toContain("203.0.113.7");
});

test("l'empreinte d'un jour ne se recoupe pas avec celle du lendemain, et le sel de la veille est effacé", async () => {
  await recordUsage(db.pool, NOW, seen());
  const next = new Date(NOW.getTime() + 86_400_000);
  await recordUsage(db.pool, next, seen());
  const { rows } = await db.pool.query("SELECT DISTINCT hash FROM usage_visitors");
  expect(rows).toHaveLength(2);
  await purgeUsage(db.pool, next);
  expect((await db.pool.query("SELECT day::text FROM usage_salts")).rows).toEqual([{ day: "2026-12-13" }]);
});

test("un compte est compté avec sa rubrique, son pays et sa langue ; erreurs 5xx et limites comptées", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid, country, locale) VALUES ('7', 'BE', 'fr') RETURNING id")).rows[0].id;
  await recordUsage(db.pool, NOW, seen({ accountId: Number(id), country: undefined, view: "forYou" }));
  await recordUsage(db.pool, NOW, seen({ view: null, status: 500 }));
  await recordUsage(db.pool, NOW, seen({ view: null, status: 429 }));
  const o = await overview(db.pool, NOW, 30);
  expect(o.totals.active1).toBe(1);
  expect(o.daily).toEqual([{ day: "2026-12-12", accounts: 1, visitors: 0 }]);
  expect(o.countries).toEqual([{ key: "BE", hits: 1 }]);
  expect(o.status.map((s) => s.key).sort()).toEqual(["429", "5xx"]);
});

test("lien à usage unique : une seule ouverture, périmé après 10 jours, jeton jamais en clair", async () => {
  const token = await createAdminLink(db.pool, NOW);
  expect(JSON.stringify((await db.pool.query("SELECT * FROM admin_links")).rows)).not.toContain(token);
  expect(await redeemAdminLink(db.pool, token, "PC", NOW)).toEqual(expect.any(String));
  expect(await redeemAdminLink(db.pool, token, "PC", NOW)).toBeNull();
  const late = await createAdminLink(db.pool, NOW);
  expect(await redeemAdminLink(db.pool, late, null, new Date(NOW.getTime() + 11 * 86_400_000))).toBeNull();
});

test("l'API répond 404 sans cookie ou avec un faux ; le lien ouvre l'accès, une seule fois", async () => {
  const { app } = await testApp(db.pool);
  const get = (url: string, cookie?: string) => app.inject({ method: "GET", url, headers: cookie ? { cookie: `${ADMIN_COOKIE}=${cookie}` } : {} });
  expect((await get("/api/admin/overview")).statusCode).toBe(404);
  expect((await get("/api/admin/accounts", "faux")).statusCode).toBe(404);
  const token = await createAdminLink(db.pool, new Date());
  const enter = (t: string) => app.inject({ method: "POST", url: "/api/admin/enter", headers: { origin: BASE }, payload: { token: t } });
  const ok = await enter(token);
  expect(ok.statusCode).toBe(200);
  const cookie = ok.cookies.find((c) => c.name === ADMIN_COOKIE)!;
  expect(cookie.value).not.toBe(token);
  expect((await get("/api/admin/overview", cookie.value)).statusCode).toBe(200);
  expect((await enter(token)).statusCode).toBe(404);
  const id = (await db.pool.query("INSERT INTO accounts (steamid, persona_name) VALUES ('9', 'Jean') RETURNING id")).rows[0].id;
  const detail = await get(`/api/admin/accounts/${id}`, cookie.value);
  expect(detail.json()).toMatchObject({ steamid: "9", personaName: "Jean", disabled: false });
  const off = await app.inject({ method: "POST", url: `/api/admin/accounts/${id}/disable`, headers: { origin: BASE, cookie: `${ADMIN_COOKIE}=${cookie.value}` } });
  expect(off.statusCode).toBe(200);
  expect((await get("/api/admin/accounts", cookie.value)).json().accounts[0].disabled).toBe(true);
  await app.close();
});

test("avec ADMIN_HOST, l'API d'administration ne répond que sur ce sous-domaine", async () => {
  const config = { ...testConfig(), adminOrigin: "https://stat.exemple.test" };
  const { app } = await testApp(db.pool, { config });
  const device = await redeemAdminLink(db.pool, await createAdminLink(db.pool, new Date()), null, new Date());
  const get = (host: string) => app.inject({ method: "GET", url: "/api/admin/me", headers: { host, cookie: `${ADMIN_COOKIE}=${device}` } });
  expect((await get("soldes.exemple.test")).statusCode).toBe(404);
  expect((await get("stat.exemple.test")).statusCode).toBe(200);
  await app.close();
});

test("avec ADMIN_HOST, la racine du sous-domaine sert la page des statistiques (balise), pas celle du site", async () => {
  const config = { ...testConfig(), adminOrigin: "https://stat.exemple.test" };
  const { app } = await testApp(db.pool, { config });
  const get = (host: string, url: string) => app.inject({ method: "GET", url, headers: { host } });
  expect((await get("stat.exemple.test", "/")).body).toContain('name="spt-admin" content="');
  expect((await get("stat.exemple.test", "/admin")).statusCode).toBe(404);
  expect((await get("soldes.exemple.test", "/admin")).statusCode).toBe(404);
  expect((await get("stat.exemple.test", "/historique")).statusCode).toBe(404);
  expect((await get("soldes.exemple.test", "/")).body).not.toContain('name="spt-admin"');
  await app.close();
});

test("un second lien utilisé depuis un navigateur déjà autorisé renouvelle son appareil au lieu d'en créer un", async () => {
  const now = new Date();
  const first = await redeemAdminLink(db.pool, await createAdminLink(db.pool, now), null, now);
  const again = await redeemAdminLink(db.pool, await createAdminLink(db.pool, now), null, now, first!);
  expect(again).toBe(first);
  const other = await redeemAdminLink(db.pool, await createAdminLink(db.pool, now), null, now, "inconnu");
  expect(other).not.toBe(first);
});
