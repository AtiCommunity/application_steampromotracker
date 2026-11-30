import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createInvite, listInvites, revokeInvite } from "../src/accounts/invites.ts";
import { deleteAccount, disableAccount, enableAccount, findAccount, registerWithInvite } from "../src/accounts/accounts.ts";
import { createSession, readSession } from "../src/security/sessions.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, invites, signups CASCADE"); });

const NOW = new Date("2026-12-01T10:00:00Z");
const later = (d: number) => new Date(NOW.getTime() + d * 86_400_000);
const register = (code: string, steamid = "1", now = NOW) =>
  registerWithInvite(db.pool, { steamid, personaName: "Nom", code }, now);
const count = async (table: string) => (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

test("code valide : compte créé, code consommé une seule fois", async () => {
  const { code } = await createInvite(db.pool, { days: 7 }, NOW);
  expect((await register(code)).ok).toBe(true);
  expect(await register(code, "2")).toEqual({ ok: false, reason: "invalid_code" });
  expect(await count("accounts")).toBe(1);
});

test("révoqué, expiré ou inconnu : aucun compte", async () => {
  const revoked = await createInvite(db.pool, { days: 7 }, NOW);
  expect(await revokeInvite(db.pool, revoked.id, NOW)).toBe(true);
  const expired = await createInvite(db.pool, { days: 7 }, NOW);
  for (const [code, at] of [[revoked.code, NOW], [expired.code, later(8)], ["AAAA", NOW]] as const) {
    expect((await register(code, "1", at)).ok).toBe(false);
  }
  expect(await count("accounts")).toBe(0);
});

test("saisie en minuscules, avec espaces ou tirets", async () => {
  const { code } = await createInvite(db.pool, { days: 7 }, NOW);
  const bare = code.replaceAll("-", "").toLowerCase();
  expect((await register(` ${bare.slice(0, 8)} ${bare.slice(8)}\n`)).ok).toBe(true);
});

test("deux inscriptions simultanées avec le même code : un seul compte", async () => {
  for (let round = 0; round < 5; round++) {
    const { code } = await createInvite(db.pool, { days: 7 }, NOW);
    const results = await Promise.all([register(code, `a${round}`), register(code, `b${round}`)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  }
  expect(await count("accounts")).toBe(5);
});

test("SteamID déjà inscrit : le code n'est pas consommé", async () => {
  const first = await createInvite(db.pool, { days: 7 }, NOW);
  const second = await createInvite(db.pool, { days: 7 }, NOW);
  await register(first.code);
  expect((await register(second.code)).ok).toBe(false);
  expect((await register(second.code, "2")).ok).toBe(true);
});

test("le code n'est pas stocké en clair ; révoquer un code utilisé ne coupe pas le compte", async () => {
  const { id, code } = await createInvite(db.pool, { days: 7 }, NOW);
  expect(code).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  await register(code);
  expect(JSON.stringify(await listInvites(db.pool))).not.toContain(code);
  await revokeInvite(db.pool, id, NOW);
  expect(await findAccount(db.pool, "1")).toMatchObject({ disabled: false });
});

async function populated() {
  const { code } = await createInvite(db.pool, { days: 7 }, NOW);
  const result = await register(code);
  const id = (result as { accountId: number }).accountId;
  const token = await createSession(db.pool, id, NOW);
  await db.pool.query(`INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
    SELECT account_id, token_hash, 'https://x', 'p', 'a', now() FROM sessions`);
  await db.pool.query(`INSERT INTO libraries VALUES ($1, '[]', now())`, [id]);
  await db.pool.query(`INSERT INTO collections (account_id, collected_at, week_start, country, min_discount, library_read_at, library_stale)
    VALUES ($1, now(), '2026-11-30', 'FR', 50, now(), false)`, [id]);
  await db.pool.query("INSERT INTO collection_failures (account_id, failed_at, reason) VALUES ($1, now(), 'internal')", [id]);
  await db.pool.query("INSERT INTO signups VALUES ('\\x00', '1', null, now())");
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
  for (const table of ["accounts", "sessions", "push_subscriptions", "libraries", "collections", "collection_failures", "signups"]) {
    expect([table, await count(table)]).toEqual([table, 0]);
  }
});
