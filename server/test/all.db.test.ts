import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedLibrary, seedUser, type SeedGame } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const WEEK = "2026-11-30";
const AT = "2026-11-30T10:00:00Z";
const all = (url: string, cookies: Record<string, string> = {}) => testApp(db.pool).then(async ({ app }) => {
  const response = await app.inject({ url: `/api/weeks/${WEEK}/games?category=all${url.replace(/^\?/, "&")}`, cookies });
  return { status: response.statusCode, body: response.json() };
});
const ids = (body: { games: { appid: number }[] }) => body.games.map((g) => g.appid);
const seed = (appids: number[], each?: (appid: number) => Partial<SeedGame>) =>
  seedCatalogRun(db.pool, WEEK, AT, appids, { each });

test("renvoie 50 jeux et un total exact, puis la page suivante, sans doublon ni trou", async () => {
  const me = await seedUser(db.pool, "1");
  await seed(Array.from({ length: 120 }, (_, i) => i + 1));
  const first = (await all("", me.cookies)).body;
  const second = (await all("?offset=50", me.cookies)).body;
  const third = (await all("?offset=100", me.cookies)).body;
  expect([first.total, first.games.length, second.games.length, third.games.length]).toEqual([120, 50, 50, 20]);
  const seen = [...ids(first), ...ids(second), ...ids(third)];
  expect(new Set(seen).size).toBe(120);
  expect((await all("?offset=500", me.cookies)).body).toEqual({ total: 120, games: [] });
});

test("les jeux possédés par le compte sont présents, marqués « possédé », et non marqués pour un autre compte", async () => {
  const [me, other] = [await seedUser(db.pool, "1"), await seedUser(db.pool, "2")];
  await seed([1, 2, 3]);
  await seedLibrary(db.pool, me.id, [2, 99]);
  const mine = (await all("?sort=name", me.cookies)).body;
  expect([mine.total, ids(mine)]).toEqual([3, [1, 2, 3]]);
  expect(mine.games.map((g: { owned: boolean }) => g.owned)).toEqual([false, true, false]);
  const theirs = (await all("?sort=name", other.cookies)).body;
  expect(ids(theirs)).toEqual([1, 2, 3]);
  expect(theirs.games.some((g: { owned: boolean }) => g.owned)).toBe(false);
});

test("un jeu rendu garde la forme d'un jeu de l'application", async () => {
  const me = await seedUser(db.pool, "1");
  await seed([1]);
  expect((await all("", me.cookies)).body.games[0]).toEqual({
    appid: 1, name: "Jeu 1", discountPct: 60, finalCents: 400, originalCents: 1000, formattedPrice: "4,00€",
    country: "FR", imageUrl: null, reviewPercent: 90, reviewCount: 12, tags: [], isNew: false, followed: false, owned: false, boughtThisWeek: false, endedAt: null, endsAt: null,
    collectedAt: "2026-11-30T10:00:00.000Z", storeUrl: "https://store.steampowered.com/app/1/",
  });
});

test("la remise minimale du compte filtre, et le total en tient compte", async () => {
  const me = await seedUser(db.pool, "1");
  await seed([1, 2, 3], (appid) => ({ discount: appid * 30 }));
  await db.pool.query("UPDATE accounts SET min_discount = 60");
  const { body } = await all("", me.cookies);
  expect([body.total, ids(body)]).toEqual([2, [3, 2]]);
});

test("la recherche ignore la casse et les accents", async () => {
  const me = await seedUser(db.pool, "1");
  const names: Record<number, string> = { 1: "Épopée des Îles", 2: "EPIC Quest", 3: "Autre" };
  await seed([1, 2, 3], (appid) => ({ name: names[appid]! }));
  expect(ids((await all(`?search=${encodeURIComponent("ÉPOP")}`, me.cookies)).body)).toEqual([1]);
  expect(ids((await all("?search=epic", me.cookies)).body)).toEqual([2]);
  expect(ids((await all("?search=E&sort=name", me.cookies)).body)).toEqual([3, 2, 1]);
  expect(ids((await all(`?search=${encodeURIComponent("ÎLES")}`, me.cookies)).body)).toEqual([1]);
  expect((await all("?search=quest", me.cookies)).body.total).toBe(1);
});

test("les jokers de LIKE ne jouent pas, et les signes dangereux ne donnent pas d'erreur", async () => {
  const me = await seedUser(db.pool, "1");
  const names: Record<number, string> = { 1: "100% Orange", 2: "a_b", 3: "axb", 4: "Back\\slash", 5: "It's" };
  await seed([1, 2, 3, 4, 5], (appid) => ({ name: names[appid]! }));
  const find = async (text: string) => (await all(`?search=${encodeURIComponent(text)}`, me.cookies));
  expect(ids((await find("100%")).body)).toEqual([1]);
  expect(ids((await find("a_b")).body)).toEqual([2]);
  expect(ids((await find("%")).body)).toEqual([1]);
  expect(ids((await find("\\")).body)).toEqual([4]);
  expect(ids((await find("'")).body)).toEqual([5]);
  expect((await find("'; DROP TABLE accounts; --")).status).toBe(200);
  // Un caractère NUL n'est pas du texte pour PostgreSQL : refus net, jamais une erreur interne.
  expect((await find("abc\u0000")).status).toBe(400);
});

test.each([
  ["search de 101 signes", `?search=${"a".repeat(101)}`],
  ["offset négatif", "?offset=-1"],
  ["offset décimal", "?offset=1.5"],
  ["offset trop grand", "?offset=20001"],
  ["tri inconnu", "?sort=prix"],
  ["search répété", "?search=a&search=b"],
])("%s : 400", async (_name, query) => {
  const me = await seedUser(db.pool, "1");
  const { status, body } = await all(query, me.cookies);
  expect([status, body]).toEqual([400, { error: "invalid_request" }]);
});

test("une recherche de 100 signes est acceptée", async () => {
  const me = await seedUser(db.pool, "1");
  expect((await all(`?search=${"a".repeat(100)}`, me.cookies)).status).toBe(200);
});

const PROFILES: Record<number, Partial<SeedGame>> = {
  1: { name: "Bravo", discount: 70, finalCents: 900, reviewPercent: 80, reviewCount: 50 },
  2: { name: "Alpha", discount: 90, finalCents: 300, reviewPercent: 95, reviewCount: 10 },
  3: { name: "Écho", discount: 70, finalCents: 100, reviewPercent: 95, reviewCount: 500 },
  4: { name: "Delta", discount: 55, finalCents: 100, reviewPercent: null, reviewCount: 0 },
};

test.each([
  ["discount", [2, 1, 3, 4]],
  ["price", [4, 3, 2, 1]],
  ["reviews", [3, 2, 1, 4]],
  ["name", [2, 1, 4, 3]],
])("tri %s ordonné et total", async (sort, expected) => {
  const me = await seedUser(db.pool, "1");
  await seed([1, 2, 3, 4], (appid) => PROFILES[appid]!);
  const order = ids((await all(`?sort=${sort}`, me.cookies)).body);
  // À égalité, le nom départage (Bravo avant Écho, Delta avant Écho).
  expect(order).toEqual(expected);
});

test("sans tri demandé, la plus forte remise d'abord", async () => {
  const me = await seedUser(db.pool, "1");
  await seed([1, 2, 3, 4], (appid) => PROFILES[appid]!);
  expect(ids((await all("", me.cookies)).body)).toEqual([2, 1, 3, 4]);
});

test("sans session : 401 not_signed_in", async () => {
  expect(await all("")).toEqual({ status: 401, body: { error: "not_signed_in" } });
});

test("semaine inconnue : liste vide, total 0 ; date invalide : 400", async () => {
  const me = await seedUser(db.pool, "1");
  const { app } = await testApp(db.pool);
  const get = async (day: string) => app.inject({ url: `/api/weeks/${day}/games?category=all`, cookies: me.cookies });
  const unknown = await get("2026-01-05");
  expect([unknown.statusCode, unknown.json()]).toEqual([200, { total: 0, games: [] }]);
  expect((await get("2026-01-06")).statusCode).toBe(400);
});

test("un compte d'un autre pays ne voit que le catalogue de son pays", async () => {
  const me = await seedUser(db.pool, "1", "US");
  await seedCatalogRun(db.pool, WEEK, AT, [1, 2], { country: "FR" });
  await seedCatalogRun(db.pool, WEEK, AT, [2], { country: "US", price: "$5.00" });
  const { body } = await all("", me.cookies);
  expect([ids(body), body.games[0].country, body.games[0].formattedPrice]).toEqual([[2], "US", "$5.00"]);
});

test("« Tout » en ordre recommandé suit les goûts du compte ; sans score, par remise", async () => {
  const me = await seedUser(db.pool, "1");
  await seed([1, 2, 3, 4], (appid) => ({ discount: appid === 4 ? 90 : 50 }));
  await db.pool.query(
    "INSERT INTO account_scores (account_id, week_start, appid, score) VALUES ($1, $2, 2, 0.9), ($1, $2, 3, 0.5)", [me.id, WEEK]);
  expect(ids((await all("", me.cookies)).body)).toEqual([2, 3, 4, 1]);
  // Un tri choisi par le compte ne dépend pas des goûts.
  expect(ids((await all("?sort=name", me.cookies)).body)).toEqual([1, 2, 3, 4]);
});

test("raison : rendue pour « Tout » et « Pour vous », absente ailleurs, sans nom ou d'un visiteur", async () => {
  const me = await seedUser(db.pool, "1");
  await seed([1, 2, 3, 4]);
  const score = (appid: number, kind: string | null, name: string | null) => db.pool.query(
    `INSERT INTO account_scores (account_id, week_start, appid, score, reason_kind, reason_appid, reason_name)
     VALUES ($1, $2, $3, 0.5, $4, $5, $6)`, [me.id, WEEK, appid, kind, name ? 900 : null, name]);
  await score(1, "played", "Mon jeu");
  await score(2, "taste", null);
  await score(3, "wishlist", null);
  const { app } = await testApp(db.pool);
  const list = async (category: string, cookies: Record<string, string> = me.cookies) =>
    (await app.inject({ url: `/api/weeks/${WEEK}/games?category=${category}&sort=name`, cookies })).json().games as
      { appid: number; reason?: unknown }[];
  for (const category of ["forYou", "all"]) {
    const games = await list(category);
    expect(games.find((g) => g.appid === 1)?.reason).toEqual({ kind: "played", appid: 900, name: "Mon jeu" });
    // Rien d'affichable : pas de clé du tout, pas d'objet à demi rempli.
    for (const appid of [2, 3]) expect(games.find((g) => g.appid === appid)).not.toHaveProperty("reason");
  }
  expect((await list("topRated")).find((g) => g.appid === 1)).not.toHaveProperty("reason");
  const visitor = await app.inject({ url: `/api/public/games?category=all&country=FR` });
  for (const g of visitor.json().games) expect(g).not.toHaveProperty("reason");
});
