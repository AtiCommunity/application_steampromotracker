import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { deleteAccount, disableAccount } from "../src/accounts/accounts.ts";
import { CatalogCollector } from "../src/collect/catalog-collector.ts";
import { classifyAccount, rescoreAccount, type FailureReason } from "../src/collect/classify.ts";
import { encryptSecret } from "../src/security/secrets.ts";
import { SteamFormatError, SteamKeyRejected, type SteamError } from "../src/steam/errors.ts";
import { DEALS_URL, ITEMS_URL, LIBRARY_URL, WISHLIST_URL } from "../src/steam/requests.ts";
import { testDb } from "./helpers/db.ts";
import { FakeSteamApi, type Stage } from "./helpers/steam.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const encryptionKey = randomBytes(32);
const STEAMID = "76561197960287930";
const PERSONAL = "0123456789abcdef0123456789abcdef";
const DAY = 86_400_000;

async function account(steamid = STEAMID) {
  const { rows } = await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid]);
  return rows[0].id as number;
}

function world(appids = Array.from({ length: 60 }, (_, i) => i + 1), extra: Record<string, unknown> = {}) {
  const api = new FakeSteamApi(appids);
  const clock = { now: new Date("2026-12-01T10:00:00Z") };
  const now = () => clock.now;
  const catalog = new CatalogCollector({ pool: db.pool, http: api, serverKey: "SERVEUR", now });
  const deps = { pool: db.pool, http: api, serverKey: "SERVEUR", encryptionKey, catalog, now, ...extra };
  const nextDay = () => { clock.now = new Date(clock.now.getTime() + DAY); };
  const reads = (url: string) => api.calls.filter((c) => c.url === url).length;
  return { api, clock, nextDay, reads, run: (id: number) => classifyAccount(deps, id), rescore: (id: number) => rescoreAccount(deps, id) };
}

/** Les scores « Pour vous » du compte, du meilleur au moins bon. */
const games = async (accountId: number) => (await db.pool.query(
  "SELECT * FROM account_scores WHERE account_id = $1 ORDER BY score DESC, appid", [accountId])).rows;
const snapshot = async () => (await Promise.all(["collections", "account_scores", "libraries"]
  .map(async (t) => JSON.stringify((await db.pool.query(`SELECT * FROM ${t} ORDER BY 1, 2`)).rows)))).join();
const failures = async () => (await db.pool.query("SELECT reason FROM collection_failures")).rows.map((r) => r.reason);

test("classement : tout le catalogue est noté, sans limite de nombre ni de remise, aucun jeu possédé", async () => {
  const { api, run } = world();
  api.deals.set(900, 90);
  const id = await account();
  await db.pool.query("UPDATE accounts SET min_discount = 70");
  for (let appid = 1; appid <= 60; appid++) api.deals.set(appid, 5);
  expect((await run(id)).status).toBe("ok");
  const rows = await games(id);
  expect(rows).toHaveLength(60);
  expect(rows.every((r) => r.appid !== 900)).toBe(true);
  const { rows: [collection] } = await db.pool.query("SELECT * FROM collections");
  expect(collection).toMatchObject({ week_start: "2026-11-30", country: "FR", library_stale: false });
});

test("les scores des semaines passées sont supprimés au classement, la semaine en cours est gardée", async () => {
  const { run } = world();
  const id = await account();
  const other = await account("76561197960287931");
  await db.pool.query(
    `INSERT INTO account_scores (account_id, week_start, appid, score) VALUES ($1, '2026-11-23', 1, 0.5), ($1, '2026-11-16', 2, 0.4), ($2, '2026-11-23', 1, 0.3)`,
    [id, other]);
  expect((await run(id)).status).toBe("ok");
  const weeksOf = async (accountId: number) => (await db.pool.query(
    "SELECT DISTINCT to_char(week_start, 'YYYY-MM-DD') AS w FROM account_scores WHERE account_id = $1 ORDER BY 1", [accountId])).rows.map((r) => r.w);
  expect(await weeksOf(id)).toEqual(["2026-11-30"]);
  // Un autre compte non classé garde ses lignes : la purge est par compte.
  expect(await weeksOf(other)).toEqual(["2026-11-23"]);
});

test("deux comptes du même pays : un seul relevé du catalogue, deux classements différents", async () => {
  const { api, run, reads } = world([1, 2, 3]);
  const [a, b] = [await account(), await account("2")];
  await run(a);
  api.owned = [{ appid: 900, name: "Possédé", playtime_forever: 100 }, { appid: 2, name: "Jeu 2", playtime_forever: 5 }];
  await run(b);
  expect(reads(DEALS_URL)).toBe(1);
  expect((await games(a)).map((r) => r.appid).sort()).toEqual([1, 2, 3]);
  expect((await games(b)).map((r) => r.appid).sort()).toEqual([1, 3]);
});

test("la première connexion d'un pays sans catalogue déclenche la collecte du catalogue puis le classement", async () => {
  const { run, reads } = world([1, 2]);
  expect((await db.pool.query("SELECT 1 FROM catalog_runs")).rowCount).toBe(0);
  expect((await run(await account())).status).toBe("ok");
  expect([(await db.pool.query("SELECT 1 FROM catalog_runs")).rowCount, reads(DEALS_URL)]).toEqual([1, 1]);
});

test.each<[Stage, SteamError | undefined, FailureReason]>([
  ["catalog", undefined, "steam_unavailable"],
  ["page2", undefined, "steam_unavailable"],
  ["page2", new SteamFormatError("x"), "steam_format"],
  ["library", undefined, "steam_unavailable"],
  ["details", undefined, "steam_unavailable"],
])("Steam échoue (%s, %o) : échec noté, aucun classement écrit", async (stage, error, reason) => {
  const { api, run } = world([1, 2, 3, 4]);
  api.pageSize = 2;
  const id = await account();
  const before = await snapshot();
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

test("bibliothèque illisible et sans copie : échec pour ce compte seul, l'autre est classé", async () => {
  const { api, run } = world([1]);
  const [lost, fine] = [await account(), await account("2")];
  api.hidden.add("SERVEUR");
  expect(await run(lost)).toEqual({ status: "failed", reason: "library_inaccessible" });
  api.hidden.clear();
  expect((await run(fine)).status).toBe("ok");
  expect((await db.pool.query("SELECT account_id FROM collections")).rows).toEqual([{ account_id: fine }]);
});

test("bibliothèque vide mais lisible : classée sans erreur", async () => {
  const { api, run } = world([1]);
  api.owned = [];
  expect((await run(await account())).status).toBe("ok");
  expect((await db.pool.query("SELECT library_stale FROM collections")).rows).toEqual([{ library_stale: false }]);
});

test("les étiquettes d'un jeu possédé absent du catalogue sont lues une fois, puis servies depuis la base", async () => {
  const { api, run, nextDay } = world([1]);
  const id = await account();
  const detailCalls = () => api.calls.filter((c) => c.url === ITEMS_URL && c.ids.includes(900)).length;
  await run(id);
  expect([detailCalls(), (await db.pool.query("SELECT 1 FROM game_infos WHERE appid = 900")).rowCount]).toEqual([1, 1]);
  nextDay();
  await run(id);
  expect(detailCalls()).toBe(1);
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
  "compte %s pendant le classement : ignoré, rien d'écrit", async (_name, remove) => {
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

/** Excellent, mais d'un genre jamais joué. */
const HIDDEN_GEM = { tag: 2, percent: 99, reviews: 100_000 };

test("un second classement de la même semaine remplace le premier au lieu de s'y ajouter", async () => {
  const { api, run } = world([1, 2, 3]);
  const id = await account();
  await run(id);
  api.owned = [{ appid: 2, name: "Jeu 2", playtime_forever: 5 }];
  await run(id);
  expect((await games(id)).map((r) => r.appid).sort()).toEqual([1, 3]);
});

test("aucun jeu possédé n'est noté, quelle que soit la remise du compte", async () => {
  const { api, run } = world([1, 2, 3, 900]);
  api.deals.set(3, 55);
  api.profiles.set(900, HIDDEN_GEM);
  api.profiles.set(3, HIDDEN_GEM);
  const id = await account();
  await db.pool.query("UPDATE accounts SET min_discount = 60");
  await run(id);
  expect((await games(id)).map((r) => r.appid).sort()).toEqual([1, 2, 3]);
});

test("un second classement le même jour ne rappelle ni le catalogue ni les détails", async () => {
  const { api, run } = world();
  const id = await account();
  await run(id);
  expect(api.calls.map((c) => c.url)).toEqual([DEALS_URL, LIBRARY_URL, WISHLIST_URL, ITEMS_URL]);
  api.calls.length = 0;
  await run(id);
  expect(api.calls.map((c) => c.url)).toEqual([LIBRARY_URL, WISHLIST_URL]);
});

test("collections.taste : faux pour une bibliothèque vide, vrai quand le temps de jeu parle", async () => {
  const { api, run, nextDay } = world([1, 2, 3]);
  const id = await account();
  api.owned = [];
  await run(id);
  nextDay();
  // Le jeu possédé a l'étiquette 1, que le jeu 1 est seul à porter dans le catalogue : les goûts parlent.
  for (const appid of [2, 3]) api.profiles.set(appid, { tag: 2, percent: 80, reviews: 100 });
  api.owned = [{ appid: 900, name: "Possédé", playtime_forever: 600 }];
  await run(id);
  expect((await db.pool.query("SELECT taste FROM collections ORDER BY id")).rows)
    .toEqual([{ taste: false }, { taste: true }]);
});

const wishlistOf = async (id: number) => (await db.pool.query(
  "SELECT appids FROM wishlists WHERE account_id = $1", [id])).rows.map((r) => r.appids);
const states = async () => (await db.pool.query(
  "SELECT wishlist_state FROM collections ORDER BY id")).rows.map((r) => r.wishlist_state);

test("liste de souhaits lue après la bibliothèque : stockée, état ok", async () => {
  const { api, run } = world([1, 2]);
  api.wishlist = [2, 1];
  const id = await account();
  expect((await run(id)).status).toBe("ok");
  expect(await wishlistOf(id)).toEqual([[2, 1]]);
  expect(await states()).toEqual(["ok"]);
  const urls = api.calls.map((c) => c.url);
  expect(urls.indexOf(WISHLIST_URL)).toBeGreaterThan(urls.indexOf(LIBRARY_URL));
});

test("liste de souhaits vide : état ok, liste vide gardée", async () => {
  const { run } = world([1]);
  const id = await account();
  await run(id);
  expect([await wishlistOf(id), await states()]).toEqual([[[]], ["ok"]]);
});

test.each<[string, SteamError | undefined]>([
  ["panne", undefined],
  ["forme inconnue", new SteamFormatError("x")],
])("liste de souhaits en échec (%s) : classement poursuivi, ancienne liste gardée, état stale", async (_n, error) => {
  const { api, run, nextDay } = world([1, 2]);
  api.wishlist = [1];
  const id = await account();
  await run(id);
  nextDay();
  api.fail("wishlist", error);
  expect((await run(id)).status).toBe("ok");
  expect(await wishlistOf(id)).toEqual([[1]]);
  expect(await states()).toEqual(["ok", "stale"]);
  expect(await failures()).toEqual([]);
});

test("liste de souhaits privée sans ancienne liste : état private, classement poursuivi", async () => {
  const { api, run } = world([1]);
  const id = await account();
  api.hiddenWishlist.add("SERVEUR");
  expect((await run(id)).status).toBe("ok");
  expect([await wishlistOf(id), await states()]).toEqual([[], ["private"]]);
});

test("liste de souhaits devenue privée ou vidée : l'ancienne est effacée, état private", async () => {
  const { api, run, nextDay } = world([1]);
  api.wishlist = [1];
  const id = await account();
  await run(id);
  nextDay();
  api.hiddenWishlist.add("SERVEUR");
  await run(id);
  expect([await wishlistOf(id), await states()]).toEqual([[], ["ok", "private"]]);
});

test("la liste de souhaits d'un compte n'est pas celle d'un autre", async () => {
  const { api, run } = world([1]);
  const [a, b] = [await account(), await account("2")];
  api.wishlist = [5];
  await run(a);
  api.wishlist = [6];
  await run(b);
  expect([await wishlistOf(a), await wishlistOf(b)]).toEqual([[[5]], [[6]]]);
});

test("raison : le jeu le plus proche du jeu le plus joué la porte ; un jeu masqué pèse sur son voisin", async () => {
  const { api, run } = world([1, 2, 3, 4, 5, 6, 7, 8]);
  api.profiles.set(900, { tag: 5, percent: 80, reviews: 100 });
  api.profiles.set(2, { tag: 5, percent: 80, reviews: 100 });
  api.profiles.set(3, { tag: 6, percent: 80, reviews: 100 });
  api.profiles.set(4, { tag: 6, percent: 80, reviews: 100 });
  api.owned = [{ appid: 900, name: "Mon jeu", playtime_forever: 6000 }];
  const id = await account();
  await db.pool.query(
    "INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, 4, 'hide', 'Quatre', now())", [id]);
  await run(id);
  const byId = new Map((await games(id)).map((r) => [r.appid as number, r]));
  expect(byId.get(2)).toMatchObject({ reason_kind: "played", reason_appid: 900, reason_name: "Mon jeu" });
  // Le jeu 4 est masqué lui-même : son voisin 3 (même étiquette) ne passe pas devant un jeu neutre.
  expect(byId.get(3)!.score).toBeLessThanOrEqual(byId.get(1)!.score);
});

test("journal : chaque étape du classement est écrite avec sa durée, sans clé ni identifiant", async () => {
  const lines: string[] = [];
  let tick = 0;
  const { api, run } = world(undefined, { log: (line: string) => lines.push(line), monotonic: () => (tick += 1000) });
  api.owned = Array.from({ length: 250 }, (_, i) => ({ appid: 1000 + i, name: `Possédé ${i}`, playtime_forever: 10 }));
  api.wishlist = [1, 2];
  const id = await account();
  await db.pool.query("UPDATE accounts SET personal_key = $2 WHERE id = $1", [id, encryptSecret(PERSONAL, encryptionKey, `steam-key:${id}`)]);
  expect((await run(id)).status).toBe("ok");
  const text = lines.join("\n");
  for (const step of ["catalogue", "bibliothèque", "liste de souhaits", "étiquettes", "envies", "calcul", "enregistrement", "total"]) {
    expect(text, step).toContain(`classement du compte ${id} : ${step}`);
  }
  expect(text).toMatch(/étiquettes[^\n]*lot 1\/3[^\n]*1\.0 s/);
  expect(text).toMatch(/étiquettes[^\n]*lot 3\/3/);
  expect(text).not.toMatch(new RegExp(`${STEAMID}|SERVEUR|${PERSONAL}`));
});

test("la bibliothèque et la liste de souhaits sont demandées en même temps", async () => {
  const { api, run } = world();
  let wishlistAsked: () => void = () => {};
  const asked = new Promise<void>((resolve) => { wishlistAsked = resolve; });
  api.onCall = async (url) => {
    if (url === WISHLIST_URL) wishlistAsked();
    // Sans parallélisme, la liste n'est demandée qu'après la bibliothèque : cette attente ne finirait jamais.
    if (url === LIBRARY_URL) await asked;
  };
  const id = await account();
  expect((await run(id)).status).toBe("ok");
});

test("recalcul : sans Steam, il suit les données enregistrées ; avant tout classement il ne fait rien", async () => {
  const { api, run, rescore } = world([1, 2, 3]);
  const id = await account();
  expect(await rescore(id)).toBe(false);
  await run(id);
  const before = await games(id);
  const calls = api.calls.length;
  await db.pool.query("UPDATE libraries SET games = $2 WHERE account_id = $1", [id, JSON.stringify([{ appid: 1, name: 'Jeu 1', playtime_forever: 60 }])]);
  expect(await rescore(id)).toBe(true);
  expect(api.calls.length).toBe(calls);
  const after = await games(id);
  expect(before.map((r) => r.appid)).toContain(1);
  expect(after.map((r) => r.appid)).not.toContain(1);
  expect((await db.pool.query("SELECT count(*)::int AS n FROM collections")).rows[0].n).toBe(1);
});
