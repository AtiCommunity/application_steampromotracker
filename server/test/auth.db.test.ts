import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createInvite } from "../src/accounts/invites.ts";
import { disableAccount } from "../src/accounts/accounts.ts";
import { SteamKeyRejected } from "../src/steam/errors.ts";
import { testApp, BASE } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { callbackQuery, fakeSteam, STEAMID } from "./helpers/openid.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, invites, signups, openid_nonces CASCADE"); });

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

test("compte inconnu : rien n'est créé avant un code valide", async () => {
  const { app, collected } = await setup();
  const { state } = await startLogin(app);
  const back = await callback(app, state);
  expect(back.headers.location).toBe("/?inscription=1");
  expect(cookieOf(back, "__Host-session")).toBeUndefined();
  expect(await count("accounts")).toBe(0);
  const signup = { "__Host-signup": cookieOf(back, "__Host-signup")! };

  const none = await post(app, "/api/signup", {}, { code: "AAAA" });
  expect([none.statusCode, none.json()]).toEqual([400, { error: "signup_expired" }]);
  const wrong = await post(app, "/api/signup", signup, { code: "AAAA" });
  expect([wrong.statusCode, wrong.json()]).toEqual([400, { error: "invalid_code" }]);

  const { code } = await createInvite(db.pool, { days: 7 }, new Date());
  const ok = await post(app, "/api/signup", signup, { code });
  expect(ok.statusCode).toBe(200);
  expect(cookieOf(ok, "__Host-session")).toBeTruthy();
  const { rows } = await db.pool.query("SELECT id, persona_name FROM accounts");
  expect(rows).toEqual([{ id: expect.any(Number), persona_name: "Joueur" }]);
  expect(collected).toEqual([rows[0].id]);
  expect(await count("signups")).toBe(0);
});

test("inscription en attente expirée après 10 minutes", async () => {
  let now = new Date();
  const { app } = await testApp(db.pool, { fetch: fakeSteam().fetch, http, now: () => now });
  const { state } = await startLogin(app);
  const back = await callback(app, state);
  now = new Date(now.getTime() + 11 * 60_000);
  const { code } = await createInvite(db.pool, { days: 7 }, now);
  const late = await post(app, "/api/signup", { "__Host-signup": cookieOf(back, "__Host-signup")! }, { code });
  expect(late.json()).toEqual({ error: "signup_expired" });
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
  ["GET", "/api/auth/steam/start"], ["GET", "/api/auth/steam/callback"], ["POST", "/api/signup"],
] as const)("11e requête en une minute → 429 : %s %s", async (method, url) => {
  const { app } = await setup();
  const send = () => app.inject({ method, url, headers: { origin: BASE },
    ...(method === "POST" ? { payload: { code: "A" } } : {}) });
  for (let i = 0; i < 10; i++) expect((await send()).statusCode).not.toBe(429);
  const last = await send();
  expect([last.statusCode, last.json()]).toEqual([429, { error: "too_many_requests" }]);
});

test("clé du serveur refusée pendant la lecture du nom : l'inscription continue, la cause est journalisée", async () => {
  const { app, logs } = await testApp(db.pool, {
    fetch: fakeSteam().fetch, http: { getJson: async () => { throw new SteamKeyRejected("clé refusée"); } } });
  const back = await callback(app, (await startLogin(app)).state);
  expect([back.statusCode, back.headers.location]).toEqual([302, "/?inscription=1"]);
  expect(logs.join("")).toContain("SteamKeyRejected");
});
