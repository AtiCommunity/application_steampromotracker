import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { decryptSecret } from "../src/security/secrets.ts";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const KEY = "0123456789abcdef0123456789ABCDEF";

async function user(steamid: string) {
  const { rows } = await db.pool.query(
    "INSERT INTO accounts (steamid, persona_name) VALUES ($1, $2) RETURNING id", [steamid, `Nom ${steamid}`]);
  const token = await createSession(db.pool, rows[0].id, new Date());
  return { id: rows[0].id as number, cookies: { [SESSION_COOKIE]: token } };
}
type User = Awaited<ReturnType<typeof user>>;

async function setup() {
  const context = await testApp(db.pool);
  const call = (who: User | null, method: "GET" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) =>
    context.app.inject({ method, url, headers: { origin: BASE }, cookies: who?.cookies ?? {},
      ...(payload ? { payload } : {}) });
  return { ...context, call };
}

const addCollection = (id: number) => db.pool.query(
  `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
   VALUES ($1, now(), '2026-11-30', 'FR', now(), false, true)`, [id]);
const row = async (id: number) => (await db.pool.query("SELECT * FROM accounts WHERE id = $1", [id])).rows[0];

test("valeurs par défaut ; sans session, 401", async () => {
  const { call } = await setup();
  const me = await user("1");
  expect((await call(me, "GET", "/api/me")).json()).toEqual({
    steamid: "1", personaName: "Nom 1", country: "FR", detectedCountry: null, minDiscount: 1, locale: "fr",
    notifyFollow: true, notifyWishlist: true, notifyTaste: false, notifySite: false, notifyHour: 18, hideAdult: true,
    hasPersonalKey: false, personalKeyInvalid: false,
  });
  for (const [method, url] of [["GET", "/api/me"], ["PATCH", "/api/me"], ["PUT", "/api/me/steam-key"],
    ["DELETE", "/api/me/steam-key"], ["DELETE", "/api/me"]] as const) {
    expect((await call(null, method, url, method === "GET" ? undefined : { key: KEY })).statusCode).toBeGreaterThanOrEqual(400);
  }
  expect((await call(null, "GET", "/api/me")).statusCode).toBe(401);
  expect((await call(null, "DELETE", "/api/me")).statusCode).toBe(401);
});

test.each([
  { country: "ZZ" }, { minDiscount: 0 }, { minDiscount: 101 }, { minDiscount: 55.5 }, { minDiscount: "60" },
  { locale: "xx" }, { inconnu: 1 }, { country: "US", steamid: "2" }, {},
])("refus 400 : %j", async (payload) => {
  const { call } = await setup();
  const me = await user("1");
  const response = await call(me, "PATCH", "/api/me", payload);
  expect([response.statusCode, response.json()]).toEqual([400, { error: "invalid_request" }]);
  expect(await row(me.id)).toMatchObject({ country: "FR", min_discount: 1, locale: "fr" });
});

test("changer seuil, pays et langue ne modifie aucune collection existante", async () => {
  const { call } = await setup();
  const me = await user("1");
  await addCollection(me.id);
  const response = await call(me, "PATCH", "/api/me", { country: "US", minDiscount: 100, locale: "en" });
  expect(response.json()).toMatchObject({ country: "US", minDiscount: 100, locale: "en" });
  await call(me, "PATCH", "/api/me", { minDiscount: 70 });
  expect(await row(me.id)).toMatchObject({ country: "US", min_discount: 70, locale: "en" });
  expect((await db.pool.query("SELECT country FROM collections")).rows).toEqual([{ country: "FR" }]);
});

test("la clé n'est jamais renvoyée ni stockée en clair", async () => {
  const { call, deps, logs } = await setup();
  const me = await user("1");
  await db.pool.query("UPDATE accounts SET personal_key_invalid = true");
  const put = await call(me, "PUT", "/api/me/steam-key", { key: ` ${KEY.slice(0, 16)} ${KEY.slice(16)}\n` });
  expect(put.statusCode).toBe(200);
  const get = await call(me, "GET", "/api/me");
  expect(get.json()).toMatchObject({ hasPersonalKey: true, personalKeyInvalid: false });
  const stored = (await row(me.id)).personal_key as Buffer;
  expect(decryptSecret(stored, deps.config.encryptionKey, `steam-key:${me.id}`)).toBe(KEY);
  const visible = put.body + get.body + stored.toString("latin1") + logs.join("");
  expect(visible.toLowerCase()).not.toContain(KEY.toLowerCase());

  await call(me, "DELETE", "/api/me/steam-key");
  expect((await call(me, "GET", "/api/me")).json()).toMatchObject({ hasPersonalKey: false });
});

test.each([`${KEY}0`, KEY.slice(1), `${KEY.slice(1)}g`, "x".repeat(500)])(
  "clé mal formée : 400 sans la recopier", async (key) => {
    const { call, logs } = await setup();
    const me = await user("1");
    const response = await call(me, "PUT", "/api/me/steam-key", { key });
    expect(response.statusCode).toBe(400);
    expect(response.body + logs.join("")).not.toContain(key);
    expect((await row(me.id)).personal_key).toBeNull();
  });

test("ajouter une clé relance la collecte seulement s'il n'y en a aucune", async () => {
  const { call, collected } = await setup();
  const fresh = await user("1");
  const old = await user("2");
  await addCollection(old.id);
  await call(fresh, "PUT", "/api/me/steam-key", { key: KEY });
  await call(old, "PUT", "/api/me/steam-key", { key: KEY });
  expect(collected).toEqual([fresh.id]);
});

test("deux comptes : chacun ne lit et ne modifie que le sien", async () => {
  const { call } = await setup();
  const first = await user("1");
  const second = await user("2");
  await call(first, "PATCH", "/api/me", { minDiscount: 80 });
  await call(first, "PUT", "/api/me/steam-key", { key: KEY });
  expect((await call(second, "GET", "/api/me")).json())
    .toMatchObject({ steamid: "2", minDiscount: 1, hasPersonalKey: false });
  await call(second, "DELETE", "/api/me/steam-key");
  expect((await call(first, "GET", "/api/me")).json()).toMatchObject({ hasPersonalKey: true });
});

test("supprimer son compte efface tout et retire le cookie", async () => {
  const { call } = await setup();
  const me = await user("1");
  const other = await user("2");
  await addCollection(me.id);
  const response = await call(me, "DELETE", "/api/me");
  expect(response.statusCode).toBe(200);
  expect(response.cookies).toContainEqual(expect.objectContaining({ name: SESSION_COOKIE, value: "" }));
  expect((await db.pool.query("SELECT id FROM accounts")).rows).toEqual([{ id: other.id }]);
  expect((await call(me, "GET", "/api/me")).statusCode).toBe(401);
});

test("l'enregistrement d'une clé personnelle est limité à cinq par minute", async () => {
  const { call } = await setup();
  const me = await user("9");
  const statuses: number[] = [];
  for (let i = 0; i < 5; i++) statuses.push((await call(me, "PUT", "/api/me/steam-key", { key: KEY })).statusCode);
  const sixth = await call(me, "PUT", "/api/me/steam-key", { key: KEY });
  expect(statuses).toEqual([200, 200, 200, 200, 200]);
  expect([sixth.statusCode, sixth.json()]).toEqual([429, { error: "too_many_requests" }]);
});

test("hideAdult : actif par défaut, se coupe et se rallume, refuse un non-booléen", async () => {
  const { call } = await setup();
  const me = await user("1");
  expect((await call(me, "PATCH", "/api/me", { hideAdult: false })).json()).toMatchObject({ hideAdult: false });
  expect((await row(me.id)).hide_adult).toBe(false);
  expect((await call(me, "PATCH", "/api/me", { hideAdult: true })).json()).toMatchObject({ hideAdult: true });
  expect((await call(me, "PATCH", "/api/me", { hideAdult: "oui" })).statusCode).toBe(400);
});
