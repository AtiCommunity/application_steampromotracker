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

test("désactiver, lister et réactiver un compte ; un identifiant inconnu rend 1", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid, persona_name) VALUES ('9', 'Nom') RETURNING id")).rows[0].id;
  expect((await run("account:disable", String(id))).code).toBe(0);
  expect((await run("account:list")).text).toContain("désactivé");
  expect((await run("account:enable", String(id))).code).toBe(0);
  expect((await run("account:enable", "999999")).code).toBe(1);
});

test.each([[[]], [["autre"]], [["account:disable"]], [["account:disable", "abc"]], [["account:disable", "-1"]],
  [["invite:create"]], [["invite:create", "--days", "3"]], [["invite:list"]], [["invite:revoke", "1"]],
])("commande invalide %j", async (argv) => {
  const result = await run(...argv);
  expect([result.code, result.text.includes("Usage")]).toEqual([2, true]);
});

test("l'aide ne parle plus des invitations", async () => {
  expect((await run()).text.toLowerCase()).not.toContain("invit");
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

async function diagnosed(steamid: string, owned: unknown[], forYou: number[] | null, taste = true) {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid])).rows[0].id as number;
  await db.pool.query("INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2, now())", [id, JSON.stringify(owned)]);
  if (forYou) {
    const c = (await db.pool.query(
      `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
       VALUES ($1, now(), '2026-11-30', 'FR', now(), false, $2) RETURNING id`, [id, taste])).rows[0].id;
    for (const [rank, appid] of forYou.entries()) {
      await db.pool.query(`INSERT INTO collection_games (collection_id, appid, rank, for_you, top_rated, top_discount)
        VALUES ($1, $2, $3, true, false, false)`, [c, appid, rank + 1]);
    }
  }
  return id;
}

test("diagnose:foryou : possédés, joués, taille de « Pour vous », goûts, recouvrement des paires, sans nom ni SteamID", async () => {
  await db.pool.query("UPDATE accounts SET disabled_at = now()");
  const a = await diagnosed("5551", [{ appid: 1, name: "Secret", playtimeMinutes: 90 }, { appid: 2, name: "B", playtimeMinutes: 0 }], [10, 11, 12, 13]);
  const b = await diagnosed("5552", [], [11, 12, 99], false);
  const c = await diagnosed("5553", [], null);
  const { code, lines, text } = await run("diagnose:foryou");
  expect(code).toBe(0);
  expect(lines).toEqual([
    `compte ${a} : 2 jeux possédés, 1 avec du temps de jeu, « Pour vous » : 4 jeux, goûts : oui`,
    `compte ${b} : 0 jeux possédés, 0 avec du temps de jeu, « Pour vous » : 3 jeux, goûts : non`,
    `compte ${c} : aucune liste`,
    `comptes ${a} et ${b} : 2 jeux communs sur 3`,
  ]);
  expect(text).not.toMatch(/Secret|555\d/);
});

test("diagnose:foryou : un argument donne l'aide et rend 2", async () => {
  const result = await run("diagnose:foryou", "1");
  expect([result.code, result.text.includes("Usage")]).toEqual([2, true]);
});
