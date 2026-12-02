import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { runAdmin } from "../src/admin.ts";
import { ConfigError } from "../src/config.ts";
import { verifyEncryptionKey } from "../src/security/key-check.ts";
import { encryptSecret } from "../src/security/secrets.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, settings CASCADE"); });

const key = randomBytes(32);
const other = randomBytes(32);

test("la première clé est retenue ; une autre clé bien formée arrête le démarrage", async () => {
  await verifyEncryptionKey(db.pool, key);
  await verifyEncryptionKey(db.pool, key);
  const refused = verifyEncryptionKey(db.pool, other);
  await expect(refused).rejects.toThrow(ConfigError);
  await expect(verifyEncryptionKey(db.pool, other)).rejects.toThrow("ENCRYPTION_KEY");
  await verifyEncryptionKey(db.pool, key);
});

test("deux démarrages simultanés avec des clés différentes : un seul passe", async () => {
  const results = await Promise.allSettled([verifyEncryptionKey(db.pool, key), verifyEncryptionKey(db.pool, other)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});

async function admin(...argv: string[]) {
  const lines: string[] = [];
  const code = await runAdmin({ argv, pool: db.pool, log: (l) => lines.push(l), now: () => new Date() });
  return { code, text: lines.join("\n") };
}

test("clé perdue : key:reset --confirm efface les clés personnelles, à ressaisir, et accepte la nouvelle", async () => {
  await verifyEncryptionKey(db.pool, key);
  await db.pool.query("INSERT INTO accounts (steamid, personal_key) VALUES ('1', $1), ('2', NULL)",
    [encryptSecret("x", key, "steam-key:1")]);
  expect((await admin("key:reset")).code).toBe(2);
  await expect(verifyEncryptionKey(db.pool, other)).rejects.toThrow(ConfigError);
  const done = await admin("key:reset", "--confirm");
  expect([done.code, done.text.includes("1")]).toEqual([0, true]);
  await verifyEncryptionKey(db.pool, other);
  const { rows } = await db.pool.query("SELECT personal_key, personal_key_invalid FROM accounts ORDER BY steamid");
  expect(rows).toEqual([
    { personal_key: null, personal_key_invalid: true }, { personal_key: null, personal_key_invalid: false },
  ]);
});
