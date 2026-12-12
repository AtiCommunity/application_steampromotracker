import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createAccount, deleteAccount, disableAccount, enableAccount, findAccount } from "../src/accounts/accounts.ts";
import { createSession, readSession } from "../src/security/sessions.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const NOW = new Date("2026-12-01T10:00:00Z");
const later = (d: number) => new Date(NOW.getTime() + d * 86_400_000);
const count = async (table: string) => (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

test("createAccount : crée le compte et renvoie son identifiant", async () => {
  const id = await createAccount(db.pool, { steamid: "1", personaName: "Nom" }, NOW);
  expect(await findAccount(db.pool, "1")).toEqual({ id, disabled: false, detected: false });
  expect((await db.pool.query("SELECT persona_name FROM accounts")).rows).toEqual([{ persona_name: "Nom" }]);
});

test("createAccount : un SteamID déjà connu renvoie le même identifiant", async () => {
  const first = await createAccount(db.pool, { steamid: "1", personaName: null }, NOW);
  expect(await createAccount(db.pool, { steamid: "1", personaName: "Autre" }, later(1))).toBe(first);
  expect(await count("accounts")).toBe(1);
});

test("createAccount : deux appels simultanés créent un seul compte", async () => {
  for (let round = 0; round < 5; round++) {
    const ids = await Promise.all([1, 2].map(() =>
      createAccount(db.pool, { steamid: `s${round}`, personaName: null }, NOW)));
    expect(ids[0]).toBe(ids[1]);
  }
  expect(await count("accounts")).toBe(5);
});

async function populated() {
  const id = await createAccount(db.pool, { steamid: "1", personaName: "Nom" }, NOW);
  const token = await createSession(db.pool, id, NOW);
  await db.pool.query(`INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
    SELECT account_id, token_hash, 'https://x', 'p', 'a', now() FROM sessions`);
  await db.pool.query(`INSERT INTO libraries VALUES ($1, '[]', now())`, [id]);
  await db.pool.query(`INSERT INTO wishlists VALUES ($1, '{1}', now())`, [id]);
  await db.pool.query(`INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
    VALUES ($1, now(), '2026-11-30', 'FR', now(), false, true)`, [id]);
  await db.pool.query("INSERT INTO collection_failures (account_id, failed_at, reason) VALUES ($1, now(), 'internal')", [id]);
  return { id, token };
}

test("désactiver ferme les sessions et les alertes, garde l'historique ; réactiver", async () => {
  const { id, token } = await populated();
  expect(await disableAccount(db.pool, id, NOW)).toBe(true);
  expect(await readSession(db.pool, token, NOW)).toBeNull();
  expect([await count("sessions"), await count("push_subscriptions"), await count("collections")]).toEqual([0, 0, 1]);
  expect((await findAccount(db.pool, "1"))?.disabled).toBe(true);
  expect(await enableAccount(db.pool, id)).toBe(true);
  expect((await findAccount(db.pool, "1"))?.disabled).toBe(false);
});

test("supprimer le compte ne laisse aucune de ses lignes", async () => {
  const { id } = await populated();
  await deleteAccount(db.pool, id);
  for (const table of ["accounts", "sessions", "push_subscriptions", "libraries", "wishlists", "collections", "collection_failures"]) {
    expect([table, await count(table)]).toEqual([table, 0]);
  }
});
