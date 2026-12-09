import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createPurger, purgeStale } from "../src/db/purge.ts";
import { createSession } from "../src/security/sessions.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, openid_nonces CASCADE"); });

const NOW = new Date("2026-12-09T10:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const count = async (table: string) => (await db.pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count as number;

async function account() {
  return (await db.pool.query("INSERT INTO accounts (steamid) VALUES ('1') RETURNING id")).rows[0].id as number;
}

test("les sessions expirées depuis plus de 30 jours disparaissent avec leurs abonnements ; les autres restent", async () => {
  const id = await account();
  await createSession(db.pool, id, days(-130)); // expire il y a 40 jours
  await createSession(db.pool, id, days(-100)); // expire il y a 10 jours
  await createSession(db.pool, id, NOW);
  await db.pool.query(
    `INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
     SELECT $1, token_hash, 'https://fcm.googleapis.com/x', 'k', 'a', $2 FROM sessions ORDER BY expires_at LIMIT 1`, [id, NOW]);
  const result = await purgeStale(db.pool, NOW);
  expect(result.sessions).toBe(1);
  expect(await count("sessions")).toBe(2);
  expect(await count("push_subscriptions")).toBe(0);
});

test("les nonces de plus d'un jour disparaissent", async () => {
  await db.pool.query("INSERT INTO openid_nonces (nonce, seen_at) VALUES ('vieux', $1), ('frais', $2)", [days(-2), days(0)]);
  const result = await purgeStale(db.pool, NOW);
  expect(result.nonces).toBe(1);
  expect((await db.pool.query("SELECT nonce FROM openid_nonces")).rows).toEqual([{ nonce: "frais" }]);
});

test("le nettoyage ne tourne qu'une fois par heure", async () => {
  const logs: string[] = [];
  let now = NOW;
  const purge = createPurger({ pool: db.pool, now: () => now, log: (line) => logs.push(line) });
  await db.pool.query("INSERT INTO openid_nonces (nonce, seen_at) VALUES ('a', $1)", [days(-2)]);
  await purge();
  await db.pool.query("INSERT INTO openid_nonces (nonce, seen_at) VALUES ('b', $1)", [days(-2)]);
  now = new Date(NOW.getTime() + 30 * 60_000);
  await purge();
  expect(await count("openid_nonces")).toBe(1); // « b » attend encore
  now = new Date(NOW.getTime() + 61 * 60_000);
  await purge();
  expect(await count("openid_nonces")).toBe(0);
  expect(logs.filter((l) => l.includes("nettoyage"))).toHaveLength(2); // une ligne par passage qui a supprimé quelque chose
});

test("les index qui servent l'historique d'un jeu et les purges existent", async () => {
  const { rows } = await db.pool.query("SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema()");
  const defs = rows.map((r) => r.indexdef as string).join("\n");
  expect(defs).toMatch(/catalog_games.*\(appid, country, week_start/);
  expect(defs).toMatch(/sessions.*\(expires_at\)/);
  expect(defs).toMatch(/openid_nonces.*\(seen_at\)/);
});
