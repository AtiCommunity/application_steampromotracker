import { afterAll, beforeAll, expect, test } from "vitest";
import { requireAccount } from "../src/security/guard.ts";
import { createSession, destroySession, readSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
let account = 0;
beforeAll(async () => {
  db = await testDb();
  account = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ('1') RETURNING id")).rows[0].id;
});
afterAll(async () => { await db.close(); });

const NOW = new Date("2026-12-01T10:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

test("le jeton n'est pas stocké en clair ; la session se lit", async () => {
  const token = await createSession(db.pool, account, NOW);
  const { rows } = await db.pool.query("SELECT * FROM sessions");
  expect(JSON.stringify(rows)).not.toContain(token);
  expect((await readSession(db.pool, token, NOW))?.accountId).toBe(account);
  expect(await readSession(db.pool, "inconnu", NOW)).toBeNull();
});

test("inutilisée 90 jours : refusée, mais la ligne reste", async () => {
  const token = await createSession(db.pool, account, NOW);
  const before = (await db.pool.query("SELECT count(*) FROM sessions")).rows[0].count;
  expect(await readSession(db.pool, token, days(91))).toBeNull();
  expect((await db.pool.query("SELECT count(*) FROM sessions")).rows[0].count).toBe(before);
});

test("utilisée au 80e jour : encore valide au 160e, une prolongation par jour", async () => {
  const token = await createSession(db.pool, account, NOW);
  expect((await readSession(db.pool, token, NOW))?.renewed).toBe(false);
  expect((await readSession(db.pool, token, days(80)))?.renewed).toBe(true);
  expect(await readSession(db.pool, token, days(160))).not.toBeNull();
});

test("compte désactivé ou session détruite : refus", async () => {
  const token = await createSession(db.pool, account, NOW);
  await db.pool.query("UPDATE accounts SET disabled_at = now()");
  expect(await readSession(db.pool, token, NOW)).toBeNull();
  await db.pool.query("UPDATE accounts SET disabled_at = NULL");
  await destroySession(db.pool, token);
  expect(await readSession(db.pool, token, NOW)).toBeNull();
});

async function guarded() {
  const built = await testApp(db.pool, { now: () => NOW });
  built.app.get("/api/prive", { preHandler: requireAccount(built.deps) }, async (request) => ({ id: request.account!.id }));
  built.app.post("/api/action", async () => ({ ok: true }));
  built.app.delete("/api/action", async () => ({ ok: true }));
  return built;
}

test("sans session, 401 ; avec, le compte ; au lendemain le cookie est renvoyé", async () => {
  const { app } = await guarded();
  expect((await app.inject("/api/prive")).statusCode).toBe(401);
  const token = await createSession(db.pool, account, days(-2));
  const response = await app.inject({ url: "/api/prive", cookies: { [SESSION_COOKIE]: token } });
  expect(response.json()).toEqual({ id: account });
  const cookie = String(response.headers["set-cookie"]);
  for (const part of ["__Host-session=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=7776000"]) {
    expect(cookie).toContain(part);
  }
});

test.each(["POST", "DELETE"] as const)("%s d'une autre origine ou sans origine : 403", async (method) => {
  const { app } = await guarded();
  const send = async (origin?: string) =>
    (await app.inject({ method, url: "/api/action", headers: origin ? { origin } : {} })).statusCode;
  expect([await send("https://autre.test"), await send(), await send("null"), await send(BASE)])
    .toEqual([403, 403, 403, 200]);
});
