import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { disableAccount } from "../src/accounts/accounts.ts";
import { SteamKeyRejected } from "../src/steam/errors.ts";
import { testApp, BASE } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { callbackQuery, fakeSteam, STEAMID } from "./helpers/openid.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, openid_nonces CASCADE"); });

const http = { getJson: async () => ({ response: { players: [{ personaname: "Joueur" }] } }) };
const setup = () => testApp(db.pool, { fetch: fakeSteam().fetch, http });
type App = Awaited<ReturnType<typeof setup>>["app"];

const cookieOf = (response: { cookies: { name: string; value: string }[] }, name: string) =>
  response.cookies.find((c) => c.name === name)?.value;
const count = async (table: string) => (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

async function startLogin(app: App) {
  const response = await app.inject("/api/auth/steam/start");
  const state = cookieOf(response, "__Host-state")!;
  return { response, state };
}

const callbackUrl = (state: string) =>
  `/api/auth/steam/callback?${new URLSearchParams(callbackQuery(new URL(BASE), state, new Date()))}`;

const callback = (app: App, state: string, url = callbackUrl(state)) =>
  app.inject({ url, cookies: { "__Host-state": state } });

const post = (app: App, url: string, cookies: Record<string, string> = {}, payload?: object) =>
  app.inject({ method: "POST", url, cookies, headers: { origin: BASE }, ...(payload ? { payload } : {}) });

const addAccount = async () =>
  (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [STEAMID])).rows[0].id;

test("départ : cookie d'état de 10 minutes et redirection vers Steam", async () => {
  const { app } = await setup();
  const { response, state } = await startLogin(app);
  expect(response.statusCode).toBe(302);
  expect(response.headers.location).toContain("https://steamcommunity.com/openid/login?");
  expect(response.headers.location).toContain(encodeURIComponent(`state=${state}`));
  expect(response.cookies[0]).toMatchObject(
    { name: "__Host-state", maxAge: 600, httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
});

test("compte connu : session ; recharger l'adresse de retour est refusé sans seconde session", async () => {
  const { app, logs } = await setup();
  await addAccount();
  const { state } = await startLogin(app);
  const url = callbackUrl(state);
  const first = await callback(app, state, url);
  expect([first.statusCode, first.headers.location]).toEqual([302, "/"]);
  expect(cookieOf(first, "__Host-session")).toBeTruthy();
  // Un rechargement rejoue la même adresse, passé la seconde suivante compris.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const again = await callback(app, state, url);
  expect([again.statusCode, again.headers.location]).toEqual([302, "/?erreur=connexion"]);
  expect(await count("sessions")).toBe(1);
  expect(logs.join("")).not.toContain("openid.sig");
});

test("compte inconnu : le compte est créé, la session ouverte et la première collecte demandée", async () => {
  const { app, collected } = await setup();
  const { state } = await startLogin(app);
  const back = await callback(app, state);
  expect([back.statusCode, back.headers.location]).toEqual([302, "/"]);
  expect(cookieOf(back, "__Host-session")).toBeTruthy();
  const { rows } = await db.pool.query("SELECT id, persona_name FROM accounts");
  expect(rows).toEqual([{ id: expect.any(Number), persona_name: "Joueur" }]);
  expect(collected).toEqual([rows[0].id]);
  expect(await count("sessions")).toBe(1);
});

test.each([
  ["profil public en GB : GB", "gb", "US", "GB"],
  ["profil sans pays : celui de l'IP", undefined, "JP", "JP"],
  ["profil dans un pays non géré, IP gérée : celle de l'IP", "ZZ", "CA", "CA"],
  ["ni profil ni IP gérés : FR", undefined, "ZZ", "FR"],
])("compte inconnu, pays par défaut — %s", async (_name, profile, ip, expected) => {
  const players = [{ personaname: "Joueur", ...(profile ? { loccountrycode: profile } : {}) }];
  const { app } = await testApp(db.pool, {
    fetch: fakeSteam().fetch, http: { getJson: async () => ({ response: { players } }) },
    geo: { country: () => ip },
  });
  const { state } = await startLogin(app);
  await callback(app, state);
  expect((await db.pool.query("SELECT country, detected_country FROM accounts")).rows).toEqual([{ country: expected, detected_country: profile || ip !== "ZZ" ? expected : null }]);
});

test("compte existant sans pays déduit : il est enregistré à la connexion, une seule fois", async () => {
  const players = [{ personaname: "Joueur", loccountrycode: "gb" }];
  const { app } = await testApp(db.pool, {
    fetch: fakeSteam().fetch, http: { getJson: async () => ({ response: { players } }) }, geo: { country: () => "US" },
  });
  await addAccount();
  await signIn(app);
  expect((await db.pool.query("SELECT detected_country FROM accounts")).rows).toEqual([{ detected_country: "GB" }]);
  players[0]!.loccountrycode = "jp";
  await signIn(app);
  expect((await db.pool.query("SELECT detected_country FROM accounts")).rows).toEqual([{ detected_country: "GB" }]);
});

test("il n'y a plus d'inscription par code : /api/signup n'existe pas", async () => {
  const { app } = await setup();
  const response = await post(app, "/api/signup", {}, { code: "AAAA" });
  expect(response.statusCode).toBe(404);
});

test("compte désactivé : pas de session", async () => {
  const { app } = await setup();
  await disableAccount(db.pool, await addAccount(), new Date());
  const back = await callback(app, (await startLogin(app)).state);
  expect(back.headers.location).toBe("/?erreur=compte");
  expect(await count("sessions")).toBe(0);
});

test("retour refusé : redirection avec invitation à recommencer", async () => {
  const { app } = await setup();
  const response = await app.inject("/api/auth/steam/callback?openid.mode=cancel&state=x");
  expect([response.statusCode, response.headers.location]).toEqual([302, "/?erreur=connexion"]);
});

async function signIn(app: App, cookies: Record<string, string> = {}) {
  const { state } = await startLogin(app);
  const back = await app.inject({ url: callbackUrl(state), cookies: { ...cookies, "__Host-state": state } });
  return cookieOf(back, "__Host-session")!;
}

test("se reconnecter dans le même navigateur garde ses alertes, sur la nouvelle session", async () => {
  const { app } = await setup();
  await addAccount();
  const old = await signIn(app);
  await db.pool.query(`INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
    SELECT account_id, token_hash, 'https://x', 'p', 'a', now() FROM sessions`);
  const fresh = await signIn(app, { "__Host-session": old });
  expect([await count("sessions"), await count("push_subscriptions")]).toEqual([1, 1]);
  await post(app, "/api/logout", { "__Host-session": fresh });
  expect(await count("push_subscriptions")).toBe(0);
});

test("déconnexion : la session ne vaut plus rien", async () => {
  const { app } = await setup();
  await addAccount();
  const token = await signIn(app);
  const out = await post(app, "/api/logout", { "__Host-session": token });
  expect(out.statusCode).toBe(200);
  expect(cookieOf(out, "__Host-session")).toBe("");
  expect(await count("sessions")).toBe(0);
});

test.each([
  ["GET", "/api/auth/steam/start"], ["GET", "/api/auth/steam/callback"],
] as const)("11e requête en une minute → 429 : %s %s", async (method, url) => {
  const { app } = await setup();
  const send = () => app.inject({ method, url, headers: { origin: BASE } });
  for (let i = 0; i < 10; i++) expect((await send()).statusCode).not.toBe(429);
  const last = await send();
  expect([last.statusCode, last.json()]).toEqual([429, { error: "too_many_requests" }]);
});

test("clé du serveur refusée pendant la lecture du nom : le compte est créé sans nom, la cause est journalisée", async () => {
  const { app, logs } = await testApp(db.pool, {
    fetch: fakeSteam().fetch, http: { getJson: async () => { throw new SteamKeyRejected("clé refusée"); } } });
  const back = await callback(app, (await startLogin(app)).state);
  expect([back.statusCode, back.headers.location]).toEqual([302, "/"]);
  expect((await db.pool.query("SELECT persona_name FROM accounts")).rows).toEqual([{ persona_name: null }]);
  expect(logs.join("")).toContain("SteamKeyRejected");
});
