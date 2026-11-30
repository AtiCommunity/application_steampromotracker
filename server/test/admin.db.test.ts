import { afterAll, beforeAll, expect, test } from "vitest";
import { runAdmin } from "../src/admin.ts";
import { loadConfig } from "../src/config.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

async function run(...argv: string[]) {
  const lines: string[] = [];
  const code = await runAdmin({ argv, pool: db.pool, log: (l) => lines.push(l), now: () => new Date() });
  return { code, text: lines.join("\n"), lines };
}

test("invite:create affiche le code une fois ; invite:list jamais", async () => {
  const created = await run("invite:create", "--days", "3");
  const code = created.text.match(/([A-Z2-9]{4}-){3}[A-Z2-9]{4}/)![0];
  const listed = await run("invite:list");
  expect([created.code, listed.code]).toEqual([0, 0]);
  expect(listed.text).not.toContain(code);
  expect(listed.text).toContain("disponible");
});

test("révocation et comptes", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid, persona_name) VALUES ('9', 'Nom') RETURNING id")).rows[0].id;
  expect((await run("account:disable", String(id))).code).toBe(0);
  expect((await run("account:list")).text).toContain("désactivé");
  expect((await run("account:enable", String(id))).code).toBe(0);
  expect((await run("invite:revoke", "999999")).code).toBe(1);
});

test.each([[[]], [["autre"]], [["invite:revoke"]], [["invite:revoke", "abc"]], [["account:disable", "-1"]],
  [["invite:create", "--days", "0"]], [["invite:create", "--jours", "3"]]])("commande invalide %j", async (argv) => {
  const result = await run(...argv);
  expect([result.code, result.text.includes("Usage")]).toEqual([2, true]);
});

test("secrets : des lignes de .env acceptées par la configuration", async () => {
  const { lines, code } = await run("secrets");
  const env = Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  expect([code, Object.keys(env)]).toEqual([0, ["ENCRYPTION_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "POSTGRES_PASSWORD"]]);
  expect(loadConfig({ ...env, BASE_URL: "https://x.test", DATABASE_URL: "postgres://x", STEAM_SERVER_KEY: "k" })
    .encryptionKey).toHaveLength(32);
});

test("push:test envoie à chaque appareil du compte, page fermée comprise", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ('77') RETURNING id")).rows[0].id;
  await db.pool.query("INSERT INTO sessions VALUES ('\\x01', $1, now(), now())", [id]);
  for (const name of ["a", "b", "c"]) {
    await db.pool.query(`INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
      VALUES ($1, '\\x01', $2, 'p', 'a', now())`, [id, `https://fcm.googleapis.com/${name}`]);
  }
  const results = { a: "sent", b: "gone", c: "failed" } as const;
  const lines: string[] = [];
  const code = await runAdmin({ argv: ["push:test", String(id)], pool: db.pool, log: (l) => lines.push(l),
    now: () => new Date(), push: { send: async (s) => results[s.endpoint.at(-1) as "a" | "b" | "c"] } });
  expect([code, lines]).toEqual([1, ["Envoyées : 1, en échec : 1, abonnements morts supprimés : 1."]]);
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions")).rowCount).toBe(2);
  expect(lines.join("")).not.toContain("fcm");
});
