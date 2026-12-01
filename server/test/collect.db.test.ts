import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { deleteAccount, disableAccount } from "../src/accounts/accounts.ts";
import { CatalogCache } from "../src/collect/catalog-cache.ts";
import { collectForAccount, type FailureReason } from "../src/collect/collect.ts";
import { encryptSecret } from "../src/security/secrets.ts";
import { SteamFormatError, SteamKeyRejected, type SteamError } from "../src/steam/errors.ts";
import { DEALS_URL, ITEMS_URL, LIBRARY_URL } from "../src/steam/requests.ts";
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

test.skip("première collecte : 50 jeux au plus, aucun possédé ni nouveau, dès 50 % quel que soit le filtre du compte", async () => {
  const { api, run } = world();
  api.deals.set(900, 90);
  const id = await account();
  await db.pool.query("UPDATE accounts SET min_discount = 70");
  for (let appid = 1; appid <= 60; appid++) api.deals.set(appid, 55);
  expect((await run(id)).status).toBe("ok");
  const rows = (await games(id)).filter((r) => r.for_you !== false);
  expect(rows).toHaveLength(50);
  expect(rows.every((r) => r.discount_pct === 55 && r.appid !== 900 && !r.is_new)).toBe(true);
  expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  const { rows: [collection] } = await db.pool.query("SELECT * FROM collections");
  expect(collection).toMatchObject(
    { week_start: "2026-11-30", country: "FR", min_discount: 50, library_stale: false });
});

test.skip("deuxième collecte : seuls les absents de la précédente sont nouveaux", async () => {
  const { api, run, nextDay } = world([1, 2]);
  const id = await account();
  await run(id);
  nextDay();
  api.deals.set(3, 60);
  await run(id);
  const latest = (await games(id)).slice(2);
  expect(latest.filter((r) => r.is_new).map((r) => r.appid)).toEqual([3]);
});

test.skip("terminée seulement quand Steam le montre, et pour ce compte seulement", async () => {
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

test.skip("au-delà de 28 jours, ou après un changement de pays, rien n'est vérifié ni marqué", async () => {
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

test.skip.each<[Stage, SteamError | undefined, FailureReason]>([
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

test.skip("catalogue vide : échec de format", async () => {
  const { run } = world([]);
  expect(await run(await account())).toEqual({ status: "failed", reason: "steam_format" });
});

test.skip("bibliothèque devenue inaccessible : la dernière lecture sert, marquée ancienne", async () => {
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

test.skip("bibliothèque jamais lue : échec, aucune collection ; vide mais lisible : réussite", async () => {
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

test.skip("la clé personnelle ne sert qu'à la bibliothèque ; refusée, elle est signalée", async () => {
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

test.skip("clé personnelle indéchiffrable : panne journalisée, jamais reprochée à l'utilisateur", async () => {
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

test.skip("compte absent ou désactivé : ignoré sans appel à Steam", async () => {
  const { api, run } = world([1]);
  const id = await account();
  await disableAccount(db.pool, id, new Date());
  expect([await run(id), await run(999999)]).toEqual([{ status: "skipped" }, { status: "skipped" }]);
  expect(api.calls).toEqual([]);
});

test.skip.each([["supprimé", () => true], ["désactivé", () => false]])(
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

test.skip("compte supprimé puis Steam en panne : échec propre", async () => {
  const { api, run } = world([1]);
  const id = await account();
  api.onCall = async (url) => { if (url === LIBRARY_URL) await deleteAccount(db.pool, id); };
  api.fail("library");
  expect(await run(id)).toEqual({ status: "failed", reason: "steam_unavailable" });
  expect(await failures()).toEqual([]);
});

test.skip("erreur interne : son nom est journalisé, jamais son message", async () => {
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

const forYou = <T extends { for_you: boolean }>(rows: T[]) => rows.filter((r) => r.for_you);
/** Excellent, mais d'un genre jamais joué : hors des 50 de « Pour vous ». */
const HIDDEN_GEM = { tag: 2, percent: 99, reviews: 100_000 };

/** Une collecte écrite comme le faisait l'ancienne version, sans les colonnes nouvelles. */
async function oldCollection(accountId: number, appids: number[]) {
  const { rows: [c] } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, min_discount,
       library_read_at, library_stale) VALUES ($1, $2, '2026-11-30', 'FR', 50, $2, false) RETURNING id`,
    [accountId, new Date("2026-11-30T10:00:00Z")]);
  for (const [index, appid] of appids.entries()) {
    await db.pool.query(
      `INSERT INTO collection_games (collection_id, appid, rank, name, discount_pct, final_cents,
         original_cents, formatted_price, ends_at, image_url, review_percent, review_count, is_new)
       VALUES ($1, $2, $3, 'Ancien', 60, 400, 1000, '4,00€', NULL, NULL, 80, 100, false)`,
      [c.id, appid, index + 1]);
  }
}

test.skip("un très bon jeu hors des 50 est gardé en mieux notés", async () => {
  const { api, run } = world();
  api.deals.set(99, 60);
  api.profiles.set(99, HIDDEN_GEM);
  const id = await account();
  await run(id);
  const rows = await games(id);
  expect(rows.find((r) => r.appid === 99)).toMatchObject({ for_you: false, top_rated: true, top_discount: true });
  expect(forYou(rows).map((r) => r.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
  expect(rows.filter((r) => r.top_rated)).toHaveLength(30);
  expect(rows.filter((r) => r.top_discount)).toHaveLength(30);
  expect((await db.pool.query("SELECT ranked FROM collections")).rows[0].ranked).toBe(true);
});

test.skip("aucune catégorie ne contient un jeu possédé ; le filtre du compte n'écarte rien à la collecte", async () => {
  const { api, run } = world([1, 2, 3, 900]);
  api.deals.set(3, 55);
  api.profiles.set(900, HIDDEN_GEM);
  api.profiles.set(3, HIDDEN_GEM);
  const id = await account();
  await db.pool.query("UPDATE accounts SET min_discount = 60");
  await run(id);
  expect((await games(id)).map((r) => r.appid).sort()).toEqual([1, 2, 3]);
});

test.skip("les catégories ne coûtent aucun appel de plus à Steam", async () => {
  const { api, run } = world();
  await run(await account());
  expect(api.calls.map((c) => c.url)).toEqual([DEALS_URL, LIBRARY_URL, ITEMS_URL]);
});

test.skip("après une collecte sans classement, les jeux des seuls classements ne sont pas nouveaux", async () => {
  const { api, run } = world();
  api.deals.set(99, 60);
  api.profiles.set(99, HIDDEN_GEM);
  const id = await account();
  // « Pour vous » d'alors : tous les jeux actuels sauf le 60.
  await oldCollection(id, Array.from({ length: 49 }, (_, i) => i + 11));
  await run(id);
  const latest = (await games(id)).slice(49);
  expect(latest.find((r) => r.appid === 99)).toMatchObject({ for_you: false, is_new: false });
  expect(latest.filter((r) => r.is_new).map((r) => r.appid)).toEqual([60]);
});

test.skip("entre deux collectes classées, un nouveau venu d'un classement est nouveau", async () => {
  const { api, run, nextDay } = world();
  const id = await account();
  await run(id);
  nextDay();
  api.deals.set(99, 60);
  api.profiles.set(99, HIDDEN_GEM);
  await run(id);
  expect((await games(id)).filter((r) => r.is_new)).toMatchObject([{ appid: 99, for_you: false }]);
});

test.skip("une offre d'un seul classement sortie du catalogue est vérifiée et marquée terminée", async () => {
  const { api, run, nextDay } = world();
  api.deals.set(99, 60);
  api.profiles.set(99, HIDDEN_GEM);
  const id = await account();
  await run(id);
  nextDay();
  api.deals.delete(99);
  api.offers.set(99, "ended");
  await run(id);
  expect((await games(id)).filter((r) => r.ended_at)).toMatchObject([{ appid: 99, for_you: false }]);
});
