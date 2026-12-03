import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { PushTarget } from "../src/push/send.ts";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";
const KEYS = { p256dh: "B".repeat(87), auth: "a".repeat(22) };

async function user(steamid: string) {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid])).rows[0].id;
  return { id: id as number, cookies: { [SESSION_COOKIE]: await createSession(db.pool, id, new Date()) } };
}
type User = Awaited<ReturnType<typeof user>>;

async function setup(result: "sent" | "gone" | "failed" = "sent") {
  const sent: [PushTarget, string][] = [];
  const context = await testApp(db.pool, { push: { send: async (s, p) => (sent.push([s, p]), result) } });
  const call = (who: User | null, method: "PUT" | "POST" | "DELETE" | "PATCH", url: string, payload?: object) =>
    context.app.inject({ method, url, headers: { origin: BASE }, cookies: who?.cookies ?? {},
      ...(payload ? { payload } : {}) });
  const subscribe = (who: User, endpoint = ENDPOINT) =>
    call(who, "PUT", "/api/push/subscription", { endpoint, keys: KEYS });
  const sendTest = (who: User | null) => call(who, "POST", "/api/push/test", { endpoint: ENDPOINT });
  return { ...context, sent, call, subscribe, sendTest };
}
const rows = async () => (await db.pool.query("SELECT account_id, endpoint FROM push_subscriptions")).rows;

test("clé publique ; abonnement et envoi réservés aux comptes connectés", async () => {
  const { app, call, sendTest } = await setup();
  expect((await app.inject("/api/push/public-key")).json()).toEqual({ publicKey: "PUBLIC" });
  expect((await call(null, "PUT", "/api/push/subscription", { endpoint: ENDPOINT, keys: KEYS })).statusCode).toBe(401);
  expect((await sendTest(null)).statusCode).toBe(401);
});

test.each([
  { endpoint: "https://autre.test/x", keys: KEYS },
  { endpoint: ENDPOINT, keys: { p256dh: "x y", auth: KEYS.auth } },
  { endpoint: ENDPOINT },
])("abonnement refusé, rien en base : %j", async (payload) => {
  const { call } = await setup();
  const response = await call(await user("1"), "PUT", "/api/push/subscription", payload);
  expect(response.statusCode).toBe(400);
  expect(await rows()).toEqual([]);
});

test("réabonnement par un autre compte : l'abonnement change de compte", async () => {
  const { subscribe } = await setup();
  const [first, second] = [await user("1"), await user("2")];
  await subscribe(first);
  expect((await subscribe(second)).statusCode).toBe(200);
  expect(await rows()).toEqual([{ account_id: second.id, endpoint: ENDPOINT }]);
});

test("notification de test ; l'abonnement d'un autre est introuvable et intouchable", async () => {
  const { subscribe, sendTest, call, sent } = await setup();
  const [me, other] = [await user("1"), await user("2")];
  await subscribe(me);
  expect((await sendTest(other)).statusCode).toBe(404);
  await call(other, "DELETE", "/api/push/subscription", { endpoint: ENDPOINT });
  expect(await rows()).toHaveLength(1);
  expect((await sendTest(me)).json()).toEqual({ result: "sent" });
  expect(sent).toHaveLength(1);
  expect(sent[0]![0]).toEqual({ endpoint: ENDPOINT, ...KEYS });
  expect(JSON.parse(sent[0]![1])).toMatchObject({ title: "Steam Promo Tracker", url: "/" });
  await call(me, "DELETE", "/api/push/subscription", { endpoint: ENDPOINT });
  expect(await rows()).toEqual([]);
});

test.each([["gone", 0], ["failed", 1]] as const)("résultat %s : %i abonnement restant", async (result, left) => {
  const { subscribe, sendTest } = await setup(result);
  const me = await user("1");
  await subscribe(me);
  expect((await sendTest(me)).json()).toEqual({ result });
  expect(await rows()).toHaveLength(left);
});

test("5 essais par minute", async () => {
  const { subscribe, sendTest } = await setup();
  const me = await user("1");
  await subscribe(me);
  for (let i = 0; i < 5; i++) expect((await sendTest(me)).statusCode).toBe(200);
  expect((await sendTest(me)).statusCode).toBe(429);
});

test("la déconnexion met fin aux alertes", async () => {
  const { subscribe, call } = await setup();
  const me = await user("1");
  await subscribe(me);
  await call(me, "POST", "/api/logout");
  expect(await rows()).toEqual([]);
});

test("les réponses de l'API ne sont jamais gardées en copie", async () => {
  const { app } = await setup();
  expect((await app.inject("/api/push/public-key")).headers["cache-control"]).toBe("no-store");
});

const OTHER_ENDPOINT = "https://fcm.googleapis.com/fcm/send/def";
test("liste des appareils : nom, état, appareil courant, jamais l'adresse d'abonnement", async () => {
  const { app, call, subscribe } = await setup();
  const me = await user("1");
  const put = (endpoint: string, extra: object) =>
    call(me, "PUT", "/api/push/subscription", { endpoint, keys: KEYS, ...extra });
  await put(ENDPOINT, { deviceName: "Firefox sur Linux" });
  await put(OTHER_ENDPOINT, {});
  const response = await app.inject({ method: "GET", url: `/api/push/devices?endpoint=${encodeURIComponent(ENDPOINT)}`, cookies: me.cookies });
  const { devices: list } = response.json() as { devices: { id: number; name: string | null; enabled: boolean; current: boolean }[] };
  expect(list.map(({ name, enabled, current }) => ({ name, enabled, current })))
    .toEqual([{ name: "Firefox sur Linux", enabled: true, current: true }, { name: null, enabled: true, current: false }]);
  expect(JSON.stringify(response.json())).not.toContain("fcm.googleapis");
  expect((await app.inject("/api/push/devices")).statusCode).toBe(401);
  void subscribe;
});

test("désactiver et réactiver un appareil ; celui d'un autre compte est intouchable", async () => {
  const { app, call, subscribe } = await setup();
  const [me, other] = [await user("1"), await user("2")];
  await subscribe(me);
  const id = (await db.pool.query("SELECT id FROM push_subscriptions")).rows[0].id;
  expect((await call(other, "PATCH", `/api/push/devices/${id}`, { enabled: false })).statusCode).toBe(404);
  expect((await call(me, "PATCH", `/api/push/devices/${id}`, { enabled: false })).statusCode).toBe(200);
  expect((await db.pool.query("SELECT enabled FROM push_subscriptions")).rows).toEqual([{ enabled: false }]);
  // La synchronisation de l'appareil lui-même ne le réactive pas ; une activation explicite, si.
  await call(me, "PUT", "/api/push/subscription", { endpoint: ENDPOINT, keys: KEYS, refresh: true });
  expect((await db.pool.query("SELECT enabled FROM push_subscriptions")).rows).toEqual([{ enabled: false }]);
  await subscribe(me);
  expect((await db.pool.query("SELECT enabled FROM push_subscriptions")).rows).toEqual([{ enabled: true }]);
  void app;
});

test("la notification de test refuse un appareil désactivé", async () => {
  const { call, subscribe, sendTest, sent } = await setup();
  const me = await user("1");
  await subscribe(me);
  await db.pool.query("UPDATE push_subscriptions SET enabled = false");
  expect((await sendTest(me)).statusCode).toBe(404);
  expect(sent).toHaveLength(0);
  void call;
});
