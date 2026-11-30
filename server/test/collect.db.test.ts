import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { deleteAccount, disableAccount } from "../src/accounts/accounts.ts";
import { CatalogCache } from "../src/collect/catalog-cache.ts";
import { collectForAccount, type FailureReason } from "../src/collect/collect.ts";
import { encryptSecret } from "../src/security/secrets.ts";
import { SteamFormatError, SteamKeyRejected, type SteamError } from "../src/steam/errors.ts";
import { DEALS_URL, LIBRARY_URL } from "../src/steam/requests.ts";
import { testDb } from "./helpers/db.ts";
import { FakeSteamApi, type Stage } from "./helpers/steam.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const encryptionKey = randomBytes(32);
const STEAMID = "76561197960287930";
const PERSONAL = "0123456789abcdef0123456789abcdef";
const DAY = 86_400_000;

async function account(steamid = STEAMID) {
  const { rows } = await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid]);
  return rows[0].id as number;
}

function world(appids = Array.from({ length: 60 }, (_, i) => i + 1)) {
  const api = new FakeSteamApi(appids);
  const clock = { now: new Date("2026-12-01T10:00:00Z") };
  const now = () => clock.now;
  const deps = { pool: db.pool, http: api, serverKey: "SERVEUR", encryptionKey,
    catalog: new CatalogCache(api, "SERVEUR", now), now };
  const nextDay = () => { clock.now = new Date(clock.now.getTime() + DAY); };
  return { api, clock, nextDay, run: (id: number) => collectForAccount(deps, id) };
}

const games = async (accountId: number) => (await db.pool.query(
  `SELECT c.id AS collection, g.* FROM collection_games g JOIN collections c ON c.id = g.collection_id
   WHERE c.account_id = $1 ORDER BY c.id, g.rank`, [accountId])).rows;
const snapshot = async () => (await Promise.all(["collections", "collection_games", "libraries"]
  .map(async (t) => JSON.stringify((await db.pool.query(`SELECT * FROM ${t} ORDER BY 1, 2`)).rows)))).join();
const failures = async () => (await db.pool.query("SELECT reason FROM collection_failures")).rows.map((r) => r.reason);

test("première collecte : 50 jeux au plus, ni possédé ni sous le seuil, aucune nouveauté", async () => {
  const { api, run } = world();
  api.deals.set(900, 90);
  const id = await account();
  await db.pool.query("UPDATE accounts SET min_discount = 70");
  for (let appid = 1; appid <= 55; appid++) api.deals.set(appid, 75);
  expect((await run(id)).status).toBe("ok");
  const rows = await games(id);
  expect(rows).toHaveLength(50);
  expect(rows.every((r) => r.discount_pct >= 70 && r.appid !== 900 && !r.is_new)).toBe(true);
  expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  const { rows: [collection] } = await db.pool.query("SELECT * FROM collections");
  expect(collection).toMatchObject(
    { week_start: "2026-11-30", country: "FR", min_discount: 70, library_stale: false });
});

test("deuxième collecte : seuls les absents de la précédente sont nouveaux", async () => {
  const { api, run, nextDay } = world([1, 2]);
  const id = await account();
  await run(id);
  nextDay();
  api.deals.set(3, 60);
  await run(id);
  const latest = (await games(id)).slice(2);
  expect(latest.filter((r) => r.is_new).map((r) => r.appid)).toEqual([3]);
});

test("terminée seulement quand Steam le montre, et pour ce compte seulement", async () => {
  const { api, run, nextDay } = world([1, 2, 3, 4]);
  const [mine, other] = [await account(), await account("2")];
  await run(mine);
  await run(other);
  nextDay();
  api.deals = new Map([[4, 60]]);
  api.offers.set(1, "ended").set(2, "discounted");
  await run(mine);
  const ended = (rows: { appid: number; ended_at: Date | null }[]) =>
    rows.filter((r) => r.ended_at).map((r) => r.appid);
  expect(ended(await games(mine))).toEqual([1]);
  expect(ended(await games(other))).toEqual([]);
});

test("au-delà de 28 jours, ou après un changement de pays, rien n'est vérifié ni marqué", async () => {
  const { api, run, clock, nextDay } = world([1, 2]);
  const id = await account();
  await run(id);
  nextDay();
  await db.pool.query("UPDATE accounts SET country = 'US'");
  api.deals = new Map([[2, 60]]);
  api.offers.set(1, "ended");
  await run(id);
  await db.pool.query("UPDATE accounts SET country = 'FR'");
  clock.now = new Date(clock.now.getTime() + 29 * DAY);
  await run(id);
  expect((await games(id)).some((r) => r.ended_at)).toBe(false);
});

test.each<[Stage, SteamError | undefined, FailureReason]>([
  ["catalog", undefined, "steam_unavailable"],
  ["page2", undefined, "steam_unavailable"],
  ["page2", new SteamFormatError("x"), "steam_format"],
  ["library", undefined, "steam_unavailable"],
  ["details", undefined, "steam_unavailable"],
  ["check", new SteamKeyRejected("x"), "steam_key_rejected"],
])("Steam échoue (%s, %o) : ancienne liste intacte, rien de terminé", async (stage, error, reason) => {
  const { api, run, nextDay } = world([1, 2, 3, 4]);
  api.pageSize = 2;
  const id = await account();
  await run(id);
  const before = await snapshot();
  nextDay();
  api.deals = new Map([[2, 60], [3, 60], [4, 60]]);
  api.offers.set(1, "ended");
  api.owned = [{ appid: 901, name: "Autre", playtime_forever: 5 }];
  api.fail(stage, error);
  expect(await run(id)).toEqual({ status: "failed", reason });
  expect(await snapshot()).toBe(before);
  expect(await failures()).toEqual([reason]);
});

test("catalogue vide : échec de format", async () => {
  const { run } = world([]);
  expect(await run(await account())).toEqual({ status: "failed", reason: "steam_format" });
});

test("bibliothèque devenue inaccessible : la dernière lecture sert, marquée ancienne", async () => {
  const { api, run, nextDay, clock } = world([1, 900]);
  const id = await account();
  await run(id);
  const firstRead = clock.now;
  nextDay();
  api.hidden.add("SERVEUR");
  expect((await run(id)).status).toBe("ok");
  const { rows } = await db.pool.query("SELECT library_stale, library_read_at FROM collections ORDER BY id");
  expect(rows[1]).toEqual({ library_stale: true, library_read_at: firstRead });
  expect((await games(id)).some((r) => r.appid === 900)).toBe(false);
});

test("bibliothèque jamais lue : échec, aucune collection ; vide mais lisible : réussite", async () => {
  const { api, run } = world([1]);
  const id = await account();
  api.hidden.add("SERVEUR");
  expect(await run(id)).toEqual({ status: "failed", reason: "library_inaccessible" });
  expect((await db.pool.query("SELECT 1 FROM collections")).rowCount).toBe(0);
  api.hidden.clear();
  api.owned = [];
  expect((await run(id)).status).toBe("ok");
  expect((await db.pool.query("SELECT library_stale FROM collections")).rows).toEqual([{ library_stale: false }]);
});

const setKey = (id: number, key = encryptionKey) => db.pool.query(
  "UPDATE accounts SET personal_key = $2 WHERE id = $1", [id, encryptSecret(PERSONAL, key, `steam-key:${id}`)]);
const keyInvalid = async () =>
  (await db.pool.query("SELECT personal_key_invalid FROM accounts")).rows[0].personal_key_invalid;

test("la clé personnelle ne sert qu'à la bibliothèque ; refusée, elle est signalée", async () => {
  const { api, run, nextDay } = world([1]);
  const id = await account();
  await setKey(id);
  await run(id);
  expect(api.calls.filter((c) => c.key === PERSONAL).map((c) => c.url)).toEqual([LIBRARY_URL]);
  expect(api.calls.filter((c) => c.url === DEALS_URL).every((c) => c.key === "SERVEUR")).toBe(true);
  api.rejected.add(PERSONAL);
  nextDay();
  expect((await run(id)).status).toBe("ok");
  expect(await keyInvalid()).toBe(true);
});

test("clé personnelle indéchiffrable : panne journalisée, jamais reprochée à l'utilisateur", async () => {
  const { run } = world([1]);
  const id = await account();
  await setKey(id, randomBytes(32));
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await run(id)).status).toBe("ok");
    expect(spy.mock.calls.flat().join(" ")).toContain("indéchiffrable");
  } finally { spy.mockRestore(); }
  expect(await keyInvalid()).toBe(false);
});

test("compte absent ou désactivé : ignoré sans appel à Steam", async () => {
  const { api, run } = world([1]);
  const id = await account();
  await disableAccount(db.pool, id, new Date());
  expect([await run(id), await run(999999)]).toEqual([{ status: "skipped" }, { status: "skipped" }]);
  expect(api.calls).toEqual([]);
});

test.each([["supprimé", () => true], ["désactivé", () => false]])(
  "compte %s pendant la collecte : ignoré, rien d'écrit", async (_name, remove) => {
    const { api, run } = world([1]);
    const id = await account();
    api.onCall = async (url) => {
      if (url !== LIBRARY_URL) return;
      await (remove() ? deleteAccount(db.pool, id) : disableAccount(db.pool, id, new Date()));
    };
    expect(await run(id)).toEqual({ status: "skipped" });
    expect((await db.pool.query("SELECT 1 FROM collections")).rowCount).toBe(0);
  });

test("compte supprimé puis Steam en panne : échec propre", async () => {
  const { api, run } = world([1]);
  const id = await account();
  api.onCall = async (url) => { if (url === LIBRARY_URL) await deleteAccount(db.pool, id); };
  api.fail("library");
  expect(await run(id)).toEqual({ status: "failed", reason: "steam_unavailable" });
  expect(await failures()).toEqual([]);
});

test("erreur interne : son nom est journalisé, jamais son message", async () => {
  const { api, run } = world([1]);
  api.onCall = async () => { throw new RangeError(`détail ${STEAMID}`); };
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await run(await account())).toEqual({ status: "failed", reason: "internal" });
    const printed = spy.mock.calls.flat().join(" ");
    expect(printed).toContain("RangeError");
    expect(printed).not.toContain(STEAMID);
  } finally { spy.mockRestore(); }
});
