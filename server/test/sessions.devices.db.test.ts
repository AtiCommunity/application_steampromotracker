import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const NOW = new Date("2026-12-03T12:00:00Z");
const KEYS = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

async function account(steamid = "1") {
  return (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid])).rows[0].id as number;
}
async function open(id: number, now = NOW) {
  const token = await createSession(db.pool, id, now);
  return { cookies: { [SESSION_COOKIE]: token } };
}
type Who = Awaited<ReturnType<typeof open>>;

async function setup() {
  const context = await testApp(db.pool, {});
  const call = (who: Who | null, method: "GET" | "PUT" | "PATCH" | "DELETE", url: string, payload?: object) =>
    context.app.inject({ method, url, headers: { origin: BASE }, cookies: who?.cookies ?? {}, ...(payload ? { payload } : {}) });
  return { ...context, call };
}
const list = async (call: Awaited<ReturnType<typeof setup>>["call"], who: Who) =>
  (await call(who, "GET", "/api/sessions")).json().devices as {
    id: number; name: string | null; current: boolean; notifications: string; createdAt: string; lastSeenAt: string | null }[];

test("réservé aux comptes connectés", async () => {
  const { call } = await setup();
  expect((await call(null, "GET", "/api/sessions")).statusCode).toBe(401);
  expect((await call(null, "PUT", "/api/session/device", { deviceName: "x" })).statusCode).toBe(401);
});

test("le navigateur annonce son nom ; la liste montre l'appareil courant et l'état des notifications", async () => {
  const { call } = await setup();
  const id = await account();
  const [mine, other] = [await open(id), await open(id)];
  expect((await call(mine, "PUT", "/api/session/device", { deviceName: "Firefox · Linux" })).statusCode).toBe(200);
  await call(other, "PUT", "/api/session/device", { deviceName: "Chrome · Android" });
  await call(other, "PUT", "/api/push/subscription", { endpoint: ENDPOINT, keys: KEYS });
  const devices = await list(call, mine);
  expect(devices.map(({ name, current, notifications }) => ({ name, current, notifications }))).toEqual([
    { name: "Firefox · Linux", current: true, notifications: "none" },
    { name: "Chrome · Android", current: false, notifications: "on" },
  ]);
  expect(JSON.stringify(devices)).not.toContain("fcm.googleapis");
});

test("une session expirée ou d'un autre compte n'est pas listée", async () => {
  const { call } = await setup();
  const [id, otherId] = [await account("1"), await account("2")];
  const mine = await open(id);
  await open(id, new Date("2026-01-01T00:00:00Z")); // expirée : 90 jours
  await open(otherId);
  expect(await list(call, mine)).toHaveLength(1);
});

test("désactiver puis réactiver les notifications d'une session", async () => {
  const { call } = await setup();
  const id = await account();
  const [mine, other] = [await open(id), await open(id)];
  await call(other, "PUT", "/api/push/subscription", { endpoint: ENDPOINT, keys: KEYS });
  const target = (await list(call, mine)).find((d) => !d.current)!;
  expect((await call(mine, "PATCH", `/api/sessions/${target.id}`, { enabled: false })).statusCode).toBe(200);
  expect((await list(call, mine)).find((d) => !d.current)!.notifications).toBe("off");
  await call(mine, "PATCH", `/api/sessions/${target.id}`, { enabled: true });
  expect((await list(call, mine)).find((d) => !d.current)!.notifications).toBe("on");
});

test("sans abonnement, ou session d'un autre compte : 404", async () => {
  const { call } = await setup();
  const [id, otherId] = [await account("1"), await account("2")];
  const mine = await open(id);
  const stranger = await open(otherId);
  const noSub = (await list(call, mine))[0]!;
  expect((await call(mine, "PATCH", `/api/sessions/${noSub.id}`, { enabled: false })).statusCode).toBe(404);
  const strangerId = (await list(call, stranger))[0]!.id;
  expect((await call(mine, "PATCH", `/api/sessions/${strangerId}`, { enabled: false })).statusCode).toBe(404);
  expect((await call(mine, "DELETE", `/api/sessions/${strangerId}`)).statusCode).toBe(404);
  expect(await list(call, stranger)).toHaveLength(1);
});

test("déconnecter un appareil ferme sa session et retire son abonnement ; pas la session courante", async () => {
  const { call } = await setup();
  const id = await account();
  const [mine, other] = [await open(id), await open(id)];
  await call(other, "PUT", "/api/push/subscription", { endpoint: ENDPOINT, keys: KEYS });
  const devices = await list(call, mine);
  const [current, target] = [devices.find((d) => d.current)!, devices.find((d) => !d.current)!];
  expect((await call(mine, "DELETE", `/api/sessions/${current.id}`)).statusCode).toBe(400);
  expect((await call(mine, "DELETE", `/api/sessions/${target.id}`)).statusCode).toBe(200);
  expect(await list(call, mine)).toHaveLength(1);
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions")).rowCount).toBe(0);
  expect((await call(other, "GET", "/api/sessions")).statusCode).toBe(401);
});

test("le nom doit être court et non vide", async () => {
  const { call } = await setup();
  const mine = await open(await account());
  expect((await call(mine, "PUT", "/api/session/device", { deviceName: "" })).statusCode).toBe(400);
  expect((await call(mine, "PUT", "/api/session/device", { deviceName: "x".repeat(81) })).statusCode).toBe(400);
});
