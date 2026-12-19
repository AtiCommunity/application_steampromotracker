import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedCatalogRun, seedLibrary, seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos CASCADE");
});

const user = (steamid: string, country = "FR") => seedUser(db.pool, steamid, country);
const catalogRun = (week: string, at: string, appids: number[], options: Parameters<typeof seedCatalogRun>[4] = {}) =>
  seedCatalogRun(db.pool, week, at, appids, options);

async function collection(
  account: number, collectedAt: string, week: string,
  options: { country?: string; stale?: boolean; taste?: boolean; wishlistState?: string } = {},
) {
  const { country = "FR", stale = false, taste = true, wishlistState = "none" } = options;
  const { rows } = await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste, wishlist_state)
     VALUES ($1, $2, $3, $4, '2026-11-01T00:00:00Z', $5, $6, $7) RETURNING id`,
    [account, collectedAt, week, country, stale, taste, wishlistState]);
  return rows[0].id as number;
}

/** Le classement « Pour vous » du compte : un score par jeu. */
async function scores(account: number, week: string, entries: [number, number][]) {
  for (const [appid, score] of entries) {
    await db.pool.query("INSERT INTO account_scores (account_id, week_start, appid, score) VALUES ($1, $2, $3, $4)",
      [account, week, appid, score]);
  }
}

async function get(url: string, cookies: Record<string, string> = {}) {
  const { app } = await testApp(db.pool);
  const response = await app.inject({ url, cookies });
  return { status: response.statusCode, body: response.json() };
}
const order = (games: { appid: number }[]) => games.map((g) => g.appid);
const list = (category: string, cookies: Record<string, string>, query = "", week = "2026-11-30") =>
  get(`/api/weeks/${week}/games?category=${category}${query}`, cookies);
const WEEK = "2026-11-30";

test("sans session : 401", async () => {
  expect((await get("/api/weeks")).status).toBe(401);
  expect((await get(`/api/weeks/${WEEK}`)).status).toBe(401);
  expect((await get(`/api/weeks/${WEEK}/games?category=all`)).status).toBe(401);
});

test("compte sans collecte : listes vides", async () => {
  const me = await user("1");
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 1, lastSuccessAt: null, catalogReady: false, lastFailure: null, libraryWarning: null });
});

test("semaines récentes d'abord, chaque jeu compté une fois ; échec et bibliothèque ancienne signalés", async () => {
  const me = await user("1");
  await catalogRun("2026-11-23", "2026-11-24T04:00:00Z", [1]);
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-11-24T04:00:00Z", "2026-11-23");
  await collection(me.id, "2026-11-30T04:00:00Z", WEEK);
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, '2026-11-30T03:00:00Z', 'internal')`, [me.id]);
  expect((await get("/api/weeks", me.cookies)).body.lastFailure).toBeNull();
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK, { stale: true });
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, '2026-12-02T04:00:00Z', 'steam_unavailable')`, [me.id]);
  expect((await get("/api/weeks", me.cookies)).body).toEqual({
    weeks: [{ weekStart: WEEK, count: 3 }, { weekStart: "2026-11-23", count: 1 }],
    minDiscount: 1,
    lastSuccessAt: "2026-12-01T04:00:00.000Z",
    catalogReady: true,
    lastFailure: { at: "2026-12-02T04:00:00.000Z", reason: "steam_unavailable" },
    libraryWarning: { readAt: "2026-11-01T00:00:00.000Z" },
  });
});

test("la semaine rend l'accueil : un extrait de chaque catégorie, le total et le nombre de jeux masqués", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK);
  await scores(me.id, WEEK, [[1, 0.2], [2, 0.9], [3, 0.5]]);
  const { body } = await get(`/api/weeks/${WEEK}`, me.cookies);
  expect(body).toMatchObject({ weekStart: WEEK, minDiscount: 1, total: 3, hidden: 0, taste: true });
  expect(Object.keys(body.leads).sort()).toEqual(["discounts", "ending", "followed", "forYou", "gifts", "news", "topRated", "wishlist"]);
  expect(order(body.leads.forYou)).toEqual([2, 3, 1]);
  expect(body.leads.forYou[0]).toEqual({
    appid: 2, name: "Jeu 2", discountPct: 60, finalCents: 400, originalCents: 1000, formattedPrice: "4,00€",
    country: "FR", imageUrl: null, reviewPercent: 90, reviewCount: 12, tags: [], isNew: false, followed: false, owned: false, boughtThisWeek: false, endedAt: null, endsAt: null,
    collectedAt: "2026-12-01T04:00:00.000Z", storeUrl: "https://store.steampowered.com/app/2/",
  });
  expect(body.leads.discounts).toEqual([]);
  expect(JSON.stringify(body)).not.toContain("tagIds");
});

test("l'accueil ne montre que des promos en cours, 31 « Pour vous » au plus, 30 mieux notés, 30 remises, 20 nouveautés", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1]);
  const many = Array.from({ length: 44 }, (_, i) => i + 10);
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", many, { each: () => ({ reviewCount: 80, reviewPercent: 95 }) });
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 10");
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK);
  await scores(me.id, WEEK, many.map((appid) => [appid, 1 - appid / 100] as [number, number]));
  const { leads } = (await get(`/api/weeks/${WEEK}`, me.cookies)).body;
  expect(leads.forYou).toHaveLength(31);
  expect(leads.topRated).toHaveLength(30);
  expect(leads.discounts).toHaveLength(30);
  expect(leads.news).toHaveLength(20);
  for (const category of Object.values(leads) as { appid: number }[][]) expect(order(category)).not.toContain(10);
});

test("un compte ne voit jamais les données d'un autre", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [7]);
  await collection(other.id, "2026-12-01T04:00:00Z", WEEK);
  await scores(other.id, WEEK, [[7, 1]]);
  await db.pool.query(`INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{"appid":7}]', now())`, [other.id]);
  await db.pool.query(`INSERT INTO collection_failures (account_id, failed_at, reason)
    VALUES ($1, now(), 'internal')`, [other.id]);
  expect((await get("/api/weeks", me.cookies)).body)
    .toEqual({ weeks: [], minDiscount: 1, lastSuccessAt: null, catalogReady: true, lastFailure: null, libraryWarning: null });
  // Le catalogue est commun au pays ; ni le classement ni la bibliothèque de l'autre n'y paraissent.
  const week = (await get(`/api/weeks/${WEEK}`, me.cookies)).body;
  expect(week).toMatchObject({ total: 1, hidden: 0, taste: true });
  expect(week.leads.forYou).toEqual([]);
  expect(order((await list("all", me.cookies)).body.games)).toEqual([7]);
  // Pour le compte qui possède le jeu 7, il est marqué ; pour moi, jamais.
  expect((await list("all", me.cookies)).body.games[0]).toMatchObject({ appid: 7, owned: false });
  expect((await list("all", other.cookies)).body.games[0]).toMatchObject({ appid: 7, owned: true });
});

test.each(["2026-12-01", "2026-11-3", "hier", "2026-13-01", "2026-02-30", "9999-99-99"])(
  "date refusée : %s", async (day) => {
    const me = await user("1");
    expect((await get(`/api/weeks/${day}`, me.cookies)).status).toBe(400);
    expect((await list("all", me.cookies, "", day)).status).toBe(400);
  });

test.each([
  "&category=autre", "&sort=prix", "&sort=name&dir=up", "&sort=name&dir=", "&offset=-1", "&offset=1.5", "&offset=abc", "&offset=99999999",
  `&search=${"a".repeat(101)}`, "&search=a%00b", "&letter=ab", "&letter=1", "&letter=%24", "&letter=0-9a",
])("liste : requête refusée %s", async (query) => {
  const me = await user("1");
  expect((await list("all", me.cookies, query)).status).toBe(400);
});

test("« Pour vous » : tout le catalogue de la semaine, classé par le score du compte ; les jeux possédés en sont absents", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4, 5]);
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK);
  await scores(me.id, WEEK, [[1, 0.1], [2, 0.7], [3, 0.4], [4, 0.9], [5, 0.2]]);
  await scores(other.id, WEEK, [[1, 1]]);
  await library(me.id, [4]);
  const { body } = await list("forYou", me.cookies);
  expect(order(body.games)).toEqual([2, 3, 5, 1]);
  expect(body.total).toBe(4);
  expect(order((await list("forYou", other.cookies)).body.games)).toEqual([1]);
});

test("ordre recommandé : les promos finies passent en dernier ; un tri choisi les remet à leur place", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3]);
  await discount(1, 90);
  await discount(2, 70);
  await discount(3, 50);
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 1");
  expect(order((await list("all", me.cookies)).body.games)).toEqual([2, 3, 1]);
  expect(order((await list("all", me.cookies, "&sort=discount")).body.games)).toEqual([1, 2, 3]);
});

test("tris : remise, prix, avis, nom, chacun total", async () => {
  const me = await user("1");
  const data: Record<number, { name: string; discount: number; finalCents: number; reviewPercent: number | null; reviewCount: number }> = {
    1: { name: "Beta", discount: 50, finalCents: 300, reviewPercent: 80, reviewCount: 10 },
    2: { name: "Alpha", discount: 50, finalCents: 100, reviewPercent: 95, reviewCount: 10 },
    3: { name: "Gamma", discount: 90, finalCents: 200, reviewPercent: null, reviewCount: 0 },
  };
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3], { each: (appid) => data[appid] });
  const sorted = async (sort: string) => order((await list("all", me.cookies, `&sort=${sort}`)).body.games);
  expect(await sorted("discount")).toEqual([3, 2, 1]);
  expect(await sorted("price")).toEqual([2, 3, 1]);
  expect(await sorted("reviews")).toEqual([2, 1, 3]);
  expect(await sorted("name")).toEqual([2, 1, 3]);
  // Le sens se choisit ; les jeux sans avis restent en dernier dans les deux sens.
  expect(await sorted("discount&dir=asc")).toEqual([2, 1, 3]);
  expect(await sorted("price&dir=desc")).toEqual([1, 3, 2]);
  expect(await sorted("name&dir=desc")).toEqual([3, 1, 2]);
  expect(await sorted("reviews&dir=asc")).toEqual([1, 2, 3]);
});

test("« Mieux notés » : seuls les jeux bien notés, du mieux noté au moins bien noté", async () => {
  const me = await user("1");
  const reviews: Record<number, { reviewPercent: number | null; reviewCount: number }> = {
    1: { reviewPercent: 99, reviewCount: 5000 }, 2: { reviewPercent: 80, reviewCount: 30 },
    3: { reviewPercent: null, reviewCount: 0 }, 4: { reviewPercent: 95, reviewCount: 800 },
  };
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4], { each: (appid) => reviews[appid] });
  expect(order((await list("topRated", me.cookies)).body.games)).toEqual([1, 4, 2]);
});

test("« Grosses remises » : au moins 50 avis et 70 % d'avis positifs, de la plus grosse remise à la plus petite", async () => {
  const me = await user("1");
  const base: Record<number, { reviewPercent: number; reviewCount: number }> = {
    1: { reviewPercent: 90, reviewCount: 50 }, 2: { reviewPercent: 90, reviewCount: 49 },
    3: { reviewPercent: 70, reviewCount: 500 }, 4: { reviewPercent: 69, reviewCount: 500 },
  };
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4], { each: (appid) => base[appid] });
  await discount(1, 60);
  await discount(3, 85);
  await discount(4, 99);
  expect(order((await list("discounts", me.cookies)).body.games)).toEqual([3, 1]);
});

test("« Dernières nouveautés » : les jeux ajoutés le plus récemment d'abord, jamais vide tant qu'il y a des promos", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-11-30T10:00:00Z", [1, 2]);
  // Premier relevé de la semaine : la rubrique n'est pas vide, mais aucun jeu n'a le badge « Nouveau ».
  const first = await list("news", me.cookies);
  expect(order(first.body.games)).toEqual([1, 2]);
  expect(first.body.games.some((g: { isNew: boolean }) => g.isNew)).toBe(false);
  await catalogRun(WEEK, "2026-12-01T10:00:00Z", [1, 2, 3]);
  const { body } = await list("news", me.cookies);
  expect(order(body.games)[0]).toBe(3);
  expect(body.games[0].isNew).toBe(true);
  expect((await list("all", me.cookies)).body.games.filter((g: { isNew: boolean }) => g.isNew).map((g: { appid: number }) => g.appid))
    .toEqual([3]);
  // Un relevé plus récent sans nouveau jeu : le 3 reste en tête (continuité), sans badge.
  await catalogRun(WEEK, "2026-12-02T10:00:00Z", [1, 2, 3]);
  const later = await list("news", me.cookies);
  expect(order(later.body.games)[0]).toBe(3);
  expect(later.body.games.some((g: { isNew: boolean }) => g.isNew)).toBe(false);
});

test("« Derniers moments » : seulement les promos qui finissent dans moins de 3 jours, la plus proche d'abord", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4]);
  await db.pool.query(`UPDATE catalog_games SET ends_at = now() + interval '2 days' WHERE appid = 1`);
  await db.pool.query(`UPDATE catalog_games SET ends_at = now() + interval '5 hours' WHERE appid = 2`);
  await db.pool.query(`UPDATE catalog_games SET ends_at = now() + interval '6 days' WHERE appid = 3`);
  await db.pool.query(`UPDATE catalog_games SET ends_at = now() - interval '1 hour' WHERE appid = 4`);
  expect(order((await list("ending", me.cookies)).body.games)).toEqual([2, 1]);
});

const library = (account: number, appids: number[]) => seedLibrary(db.pool, account, appids);

test("« À offrir » : jeux possédés en promo en cours, du plus remisé au moins remisé puis par nom", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1, 2, 3, 4, 5, 6]);
  await discount(1, 70);
  await discount(2, 90);
  await discount(3, 70);
  await discount(4, 40);
  await db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 6");
  await library(me.id, [1, 2, 3, 4, 6, 99]);
  await library(other.id, [5]);
  await threshold(me.id, 50);
  const { body } = await list("gifts", me.cookies);
  expect(order(body.games)).toEqual([2, 1, 3]);
  expect(body.total).toBe(3);
  expect(body.games[0]).toMatchObject({ appid: 2, discountPct: 90, country: "FR", storeUrl: "https://store.steampowered.com/app/2/" });
  expect(order((await list("gifts", other.cookies)).body.games)).toEqual([5]);
  // « Tout » montre aussi les jeux possédés, marqués ; les autres rubriques ne les montrent pas.
  const all = (await list("all", me.cookies)).body.games as { appid: number; owned: boolean }[];
  expect(all.find((g) => g.appid === 2)).toMatchObject({ owned: true });
  expect(all.find((g) => g.appid === 5)).toMatchObject({ owned: false });
  expect(all.map((g) => g.appid)).toEqual(expect.arrayContaining([1, 2, 3, 5]));
  expect(order((await list("news", me.cookies)).body.games)).toEqual([5]);
});

test("« Tout » : « acheté cette semaine-là » seulement pour un jeu apparu dans la bibliothèque pendant la semaine, hors première lecture", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1, 2, 3]);
  await library(me.id, [1, 2, 3]);
  await db.pool.query(
    `INSERT INTO owned_games (account_id, appid, first_seen_at, baseline) VALUES
       ($1, 1, '2026-12-02T10:00:00Z', false), ($1, 2, '2026-12-02T10:00:00Z', true), ($1, 3, '2026-11-20T10:00:00Z', false)`, [me.id]);
  const games = (await list("all", me.cookies)).body.games as { appid: number; boughtThisWeek: boolean }[];
  expect(games.filter((g) => g.boughtThisWeek).map((g) => g.appid)).toEqual([1]);
});

test("« À offrir » : un compte sans bibliothèque enregistrée n'en a aucun", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1]);
  expect((await list("gifts", me.cookies)).body).toEqual({ total: 0, games: [] });
});

const wishlist = (account: number, appids: number[]) => db.pool.query(
  "INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, $2, now()) ON CONFLICT (account_id) DO UPDATE SET appids = EXCLUDED.appids",
  [account, appids]);

test("« Ma liste de souhaits Steam en promo » : les jeux de la liste en promo, possédés compris, du plus remisé au moins remisé puis par nom ; masqués exclus", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1, 2, 3, 4, 5, 6]);
  await discount(1, 70);
  await discount(2, 90);
  await discount(3, 70);
  await discount(4, 40);
  await collection(me.id, "2026-11-30T04:00:00Z", WEEK, { wishlistState: "ok" });
  await collection(other.id, "2026-11-30T04:00:00Z", WEEK, { wishlistState: "ok" });
  await wishlist(me.id, [1, 2, 3, 4, 5, 99]);
  await wishlist(other.id, [6]);
  await library(me.id, [2]);
  await db.pool.query("INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, 5, 'hide', 'Jeu 5', now())", [me.id]);
  await threshold(me.id, 50);
  const { body } = await list("wishlist", me.cookies);
  expect(order(body.games)).toEqual([2, 1, 3]);
  expect(body.total).toBe(3);
  // Un autre compte ne voit que sa propre liste.
  expect(order((await list("wishlist", other.cookies)).body.games)).toEqual([6]);
});

test.each([["ok"], ["stale"], ["private"], ["none"]])("la semaine donne l'état de la liste de souhaits : %s", async (state) => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1]);
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK, { wishlistState: state });
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.wishlistState).toBe(state);
});

test("l'état de la liste de souhaits : « none » sans collecte, celui de la dernière collecte de la semaine sinon, jamais celui d'un autre compte", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1]);
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.wishlistState).toBe("none");
  await collection(me.id, "2026-11-30T04:00:00Z", WEEK, { wishlistState: "private" });
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK, { wishlistState: "ok" });
  await collection(other.id, "2026-12-02T04:00:00Z", WEEK, { wishlistState: "stale" });
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.wishlistState).toBe("ok");
});

test("un pays différent : le compte ne voit que le catalogue de son pays", async () => {
  const me = await user("1", "US");
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1, 2], { country: "FR" });
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [2], { country: "US", price: "$5.00" });
  const { body } = await list("all", me.cookies);
  expect(order(body.games)).toEqual([2]);
  expect(body.games[0]).toMatchObject({ country: "US", formattedPrice: "$5.00" });
});

async function threshold(account: number, value: number) {
  await db.pool.query("UPDATE accounts SET min_discount = $2 WHERE id = $1", [account, value]);
}
const discount = (appid: number, value: number, week = WEEK) => db.pool.query(
  "UPDATE catalog_games SET discount_pct = $3 WHERE appid = $1 AND week_start = $2", [appid, week, value]);

test("la remise minimale actuelle filtre toutes les listes, sans rien effacer", async () => {
  const me = await user("1");
  await catalogRun("2026-11-23", "2026-11-24T04:00:00Z", [4]);
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1, 2, 3]);
  await collection(me.id, "2026-11-24T04:00:00Z", "2026-11-23");
  await collection(me.id, "2026-11-30T04:00:00Z", WEEK);
  await scores(me.id, WEEK, [[1, 0.3], [2, 0.2], [3, 0.1]]);
  await discount(2, 80);
  await discount(3, 90);
  await threshold(me.id, 80);
  // « Tout » suit les goûts du compte (2 avant 3), comme « Pour vous » ; à la limite, le jeu reste.
  expect(order((await list("all", me.cookies)).body.games)).toEqual([2, 3]);
  expect(order((await list("forYou", me.cookies)).body.games)).toEqual([2, 3]);
  expect(await get(`/api/weeks/${WEEK}`, me.cookies)).toMatchObject({ body: { minDiscount: 80, total: 2, hidden: 1 } });
  expect((await get("/api/weeks", me.cookies)).body).toMatchObject({ minDiscount: 80 });
  // L'historique garde la semaine dont tous les jeux sont masqués.
  expect((await get("/api/weeks", me.cookies)).body.weeks)
    .toEqual([{ weekStart: WEEK, count: 2 }, { weekStart: "2026-11-23", count: 0 }]);
  expect((await get("/api/weeks/2026-11-23", me.cookies)).body).toMatchObject({ total: 0, hidden: 1 });
  await threshold(me.id, 1);
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body).toMatchObject({ total: 3, hidden: 0 });
});

test("le seuil d'un autre compte ne change rien au mien", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-11-30T04:00:00Z", [1]);
  await threshold(other.id, 100);
  expect(order((await list("all", me.cookies)).body.games)).toEqual([1]);
});

test("recherche : sans accents ni majuscules, les caractères % et _ cherchés tels quels", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3], { each: (appid) => ({ name: ["Pokémon 100%", "Jeu_x", "Autre jeu"][appid - 1] }) });
  const search = async (text: string) => order((await list("all", me.cookies, `&search=${encodeURIComponent(text)}`)).body.games);
  expect(await search("pokemon")).toEqual([1]);
  expect(await search("100%")).toEqual([1]);
  expect(await search("_x")).toEqual([2]);
  expect(await search("%")).toEqual([1]);
  expect((await list("all", me.cookies, `&search=${encodeURIComponent("jeu")}`)).body.total).toBe(2);
});

test("première lettre : sans accents ni casse ; « 0-9 » pour un chiffre, « # » pour tout autre début ; elle se combine à la recherche", async () => {
  const me = await user("1");
  const names = ["Épopée", "Alpha", "alto", "7 Days", "_Zed", "日本の旅", "Beta"];
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", names.map((_, i) => i + 1), { each: (appid) => ({ name: names[appid - 1]! }) });
  const letter = async (value: string, extra = "") =>
    order((await list("all", me.cookies, `&sort=name&letter=${encodeURIComponent(value)}${extra}`)).body.games);
  expect(await letter("E")).toEqual([1]);
  expect(await letter("a")).toEqual([2, 3]);
  expect(await letter("0-9")).toEqual([4]);
  expect(await letter("#")).toEqual([5, 6]);
  expect(await letter("A", "&search=lp")).toEqual([2]);
  expect((await list("all", me.cookies, "&letter=A")).body.total).toBe(2);
  expect(await letter("")).toHaveLength(7);
});

test("pagination : 50 jeux par page, le total ne change pas avec la page", async () => {
  const me = await user("1");
  const appids = Array.from({ length: 120 }, (_, i) => i + 1);
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", appids);
  const [first, second, third] = await Promise.all([0, 50, 100].map((offset) => list("all", me.cookies, `&offset=${offset}`)));
  expect([first.body.games.length, second.body.games.length, third.body.games.length]).toEqual([50, 50, 20]);
  expect([first.body.total, second.body.total, third.body.total]).toEqual([120, 120, 120]);
  expect(new Set([...first.body.games, ...second.body.games, ...third.body.games].map((g: { appid: number }) => g.appid)).size).toBe(120);
  expect((await list("all", me.cookies, "&offset=500")).body).toEqual({ total: 120, games: [] });
});

test("la 61e lecture d'une minute pour une même session rend 429 ; une autre session n'est pas touchée", async () => {
  const [me, other] = [await user("1"), await user("2")];
  const { app } = await testApp(db.pool);
  const read = async (cookies: Record<string, string>, url = "/api/weeks") =>
    app.inject({ url, cookies });
  for (let i = 0; i < 60; i++) expect((await read(me.cookies)).statusCode).toBe(200);
  const refused = await read(me.cookies);
  expect([refused.statusCode, refused.json()]).toEqual([429, { error: "too_many_requests" }]);
  expect((await read(other.cookies)).statusCode).toBe(200);
  // Chaque route de lecture a sa propre limite.
  for (const url of [`/api/weeks/${WEEK}`, `/api/weeks/${WEEK}/games?category=all`]) {
    for (let i = 0; i < 60; i++) expect((await read(me.cookies, url)).statusCode).toBe(200);
    expect((await read(me.cookies, url)).statusCode).toBe(429);
  }
});

test("des cookies inventés ne contournent pas la limite : ils sont comptés par adresse, avant toute lecture de session", async () => {
  const { app } = await testApp(db.pool);
  const codes = new Set<number>();
  let first429 = 0;
  for (let i = 0; i < 620; i++) {
    const res = await app.inject({ url: "/api/weeks", cookies: { "__Host-session": `faux-${i}` } });
    codes.add(res.statusCode);
    if (res.statusCode === 429 && !first429) first429 = i + 1;
  }
  expect([...codes].sort()).toEqual([401, 429]);
  expect(first429).toBe(601);
});

test("un offset au-delà du plafond est refusé, le plafond lui-même est accepté", async () => {
  const me = await user("1");
  expect((await list("all", me.cookies, "&offset=20000")).status).toBe(200);
  expect((await list("all", me.cookies, "&offset=20001")).status).toBe(400);
});

test("la recherche par nom a un index de trigrammes, que le planificateur peut utiliser", async () => {
  const client = await db.pool.connect();
  try {
    // Sur une table vide le planificateur préfère l'autre index : on l'écarte le temps du plan, puis on annule.
    await client.query("BEGIN");
    await client.query("DROP INDEX catalog_games_country_week_start_search_name_idx");
    await client.query("SET LOCAL enable_seqscan = off");
    const { rows } = await client.query("EXPLAIN SELECT 1 FROM catalog_games WHERE search_name LIKE '%zelda%' ESCAPE '\\'");
    await client.query("ROLLBACK");
    expect(rows.map((r) => r["QUERY PLAN"]).join("\n")).toContain("catalog_games_search_name_trgm");
  } finally { client.release(); }
});

test("le total est le même, page pleine, dernière page, page au-delà de la fin et recherche sans résultat", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", Array.from({ length: 120 }, (_, i) => i + 1));
  const totals = await Promise.all([0, 100, 150].map(async (o) => (await list("all", me.cookies, `&offset=${o}`)).body.total));
  expect(totals).toEqual([120, 120, 120]);
  expect((await list("all", me.cookies, "&search=zzzzzzzz")).body).toEqual({ total: 0, games: [] });
});

test("la limite ne touche ni /api/health ni les fichiers de l'application", async () => {
  const { app } = await testApp(db.pool);
  for (let i = 0; i < 70; i++) {
    expect((await app.inject({ url: "/api/health" })).statusCode).toBe(200);
    expect((await app.inject({ url: "/" })).statusCode).toBe(200);
  }
});

test("`taste` est celui de la dernière collection de la semaine ; vrai sans collection", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1]);
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.taste).toBe(true);
  await collection(me.id, "2026-11-30T04:00:00Z", WEEK, { taste: true });
  await collection(me.id, "2026-12-01T04:00:00Z", WEEK, { taste: false });
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.taste).toBe(false);
  await collection(me.id, "2026-12-02T04:00:00Z", WEEK, { taste: true });
  expect((await get(`/api/weeks/${WEEK}`, me.cookies)).body.taste).toBe(true);
});

test("chaque jeu porte toutes ses étiquettes, dans l'ordre de Steam et la langue du compte", async () => {
  const [fr, en] = [await user("1"), await user("2")];
  await db.pool.query("UPDATE accounts SET locale = 'en' WHERE id = $1", [en.id]);
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [7, 8]);
  await db.pool.query("UPDATE game_infos SET tag_ids = '{3,99,1}' WHERE appid = 7");
  await db.pool.query(`INSERT INTO tags (language, id, name, read_at) VALUES
    ('french', 1, 'Action', now()), ('french', 3, 'Roguelike', now()),
    ('english', 1, 'Action', now()), ('english', 3, 'Roguelite', now())`);
  const tagsOf = (body: { games: { appid: number; tags: string[] }[] }, appid: number) => body.games.find((g) => g.appid === appid)!.tags;
  const all = (await list("all", fr.cookies)).body;
  expect([tagsOf(all, 7), tagsOf(all, 8)]).toEqual([["Roguelike", "Action"], []]);
  expect(tagsOf((await list("all", en.cookies)).body, 7)).toEqual(["Roguelite", "Action"]);
  expect(JSON.stringify(all)).not.toContain("tagIds");
});

/** Pose des étiquettes sur des jeux, et leurs noms en français. */
async function tagGames(byApp: Record<number, number[]>, names: Record<number, string> = {}) {
  for (const [appid, ids] of Object.entries(byApp)) {
    await db.pool.query("UPDATE game_infos SET tag_ids = $2::int[] WHERE appid = $1", [Number(appid), ids]);
  }
  for (const [id, name] of Object.entries(names)) {
    await db.pool.query("INSERT INTO tags (language, id, name, read_at) VALUES ('french', $1, $2, now())", [Number(id), name]);
  }
}

test.each(["a", "1,2,3,4", "1,,2", "1,a", "", "1.5", "-1", "1,1,1,1", "99999999999"])(
  "filtre étiquettes : requête refusée tags=%s", async (tags) => {
    const me = await user("1");
    expect((await list("all", me.cookies, `&tags=${tags}`)).status).toBe(400);
  });

test.each(["0", "-5", "1.5", "abc", "", "99999999999999"])("filtre prix : requête refusée maxPrice=%s", async (price) => {
  const me = await user("1");
  expect((await list("all", me.cookies, `&maxPrice=${price}`)).status).toBe(400);
});

test("tags : une étiquette garde les jeux qui la portent, deux étiquettes celles qui portent les deux ; le total suit", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4]);
  await tagGames({ 1: [10, 20], 2: [10], 3: [20, 30, 10], 4: [] });
  const one = (await list("all", me.cookies, "&tags=10")).body;
  expect(order(one.games).sort()).toEqual([1, 2, 3]);
  expect(one.total).toBe(3);
  const two = (await list("all", me.cookies, "&tags=10,20")).body;
  expect(order(two.games).sort()).toEqual([1, 3]);
  expect(two.total).toBe(2);
  expect((await list("all", me.cookies, "&tags=10,20,30")).body.total).toBe(1);
  expect((await list("all", me.cookies, "&tags=99")).body).toEqual({ total: 0, games: [] });
});

test("maxPrice : garde les jeux dont le prix final ne dépasse pas la valeur ; le total suit", async () => {
  const me = await user("1");
  const prices: Record<number, number> = { 1: 300, 2: 500, 3: 501, 4: 1200 };
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4], { each: (appid) => ({ finalCents: prices[appid] }) });
  const { body } = await list("all", me.cookies, "&maxPrice=500");
  expect(order(body.games).sort()).toEqual([1, 2]);
  expect(body.total).toBe(2);
  const both = (await list("all", me.cookies, "&maxPrice=500&sort=price")).body;
  expect(order(both.games)).toEqual([1, 2]);
});

test("tags et prix se cumulent", async () => {
  const me = await user("1");
  const prices: Record<number, number> = { 1: 300, 2: 900 };
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3], { each: (appid) => ({ finalCents: prices[appid] ?? 100 }) });
  await tagGames({ 1: [10], 2: [10], 3: [20] });
  expect(order((await list("all", me.cookies, "&tags=10&maxPrice=500")).body.games)).toEqual([1]);
});

test("/tags : sans session 401, semaine invalide 400", async () => {
  expect((await get(`/api/weeks/${WEEK}/tags`)).status).toBe(401);
  const me = await user("1");
  expect((await get("/api/weeks/2026-12-01/tags", me.cookies)).status).toBe(400);
});

test("/tags : triées par nombre décroissant puis par nom, noms de la langue du compte", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4]);
  await tagGames({ 1: [10, 20, 30], 2: [10, 20], 3: [10, 40], 4: [] }, { 10: "Action", 20: "Zèbre", 30: "Aventure", 40: "Course" });
  const { body } = await get(`/api/weeks/${WEEK}/tags`, me.cookies);
  expect(body).toEqual({ tags: [
    { id: 10, name: "Action", count: 3 }, { id: 20, name: "Zèbre", count: 2 },
    { id: 30, name: "Aventure", count: 1 }, { id: 40, name: "Course", count: 1 },
  ] });
  await db.pool.query("INSERT INTO tags (language, id, name, read_at) VALUES ('english', 10, 'Action EN', now())");
  await db.pool.query("UPDATE accounts SET locale = 'en' WHERE id = $1", [me.id]);
  expect((await get(`/api/weeks/${WEEK}/tags`, me.cookies)).body.tags).toEqual([{ id: 10, name: "Action EN", count: 3 }]);
});

test("/tags : toutes les étiquettes (pas de coupe), remise minimale respectée, jeux possédés et autre pays exclus", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3, 4], { each: (appid) => ({ discount: appid === 2 ? 20 : 60 }) });
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [5], { country: "US" });
  const many = Array.from({ length: 45 }, (_, i) => 100 + i);
  const names = Object.fromEntries(many.map((id) => [id, `T${id}`]));
  await tagGames({ 1: many, 2: [100, 101], 3: [100], 4: [100], 5: [100] }, names);
  await library(me.id, [4]);
  await threshold(me.id, 50);
  const { tags } = (await get(`/api/weeks/${WEEK}/tags`, me.cookies)).body;
  expect(tags).toHaveLength(45);
  // 100 : jeux 1, 3 et 4 (le jeu possédé compte aussi ; 2 sous la remise, 5 hors pays) ; 101 : jeu 1 seul.
  expect(tags[0]).toEqual({ id: 100, name: "T100", count: 3 });
  expect(tags[1]).toEqual({ id: 101, name: "T101", count: 1 });
});

test("un jeu masqué sort de l'accueil, des totaux et des étiquettes de ce compte seul", async () => {
  const [me, other] = [await user("1"), await user("2")];
  await catalogRun(WEEK, "2026-12-01T04:00:00Z", [1, 2, 3]);
  await tagGames({ 1: [777], 2: [777], 3: [777] }, { 777: "Masque" });
  await db.pool.query("INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, 2, 'hide', 'Jeu 2', now())", [me.id]);
  const week = (await get(`/api/weeks/${WEEK}`, me.cookies)).body;
  expect(week).toMatchObject({ total: 2, hidden: 0 });
  expect((Object.values(week.leads).flat() as { appid: number }[]).map((g) => g.appid)).not.toContain(2);
  expect((await list("all", me.cookies)).body).toMatchObject({ total: 2 });
  expect((await get(`/api/weeks/${WEEK}/tags`, me.cookies)).body.tags).toEqual([{ id: 777, name: "Masque", count: 2 }]);
  // L'autre compte voit toujours les trois jeux.
  expect((await get(`/api/weeks/${WEEK}`, other.cookies)).body.total).toBe(3);
  expect((await get(`/api/weeks/${WEEK}/tags`, other.cookies)).body.tags).toEqual([{ id: 777, name: "Masque", count: 3 }]);
});

test("contenu adulte : masqué des listes, de l'accueil, des totaux, des étiquettes et des semaines ; visible une fois le filtre coupé", async () => {
  const me = await user("1");
  await catalogRun(WEEK, "2026-12-01T09:00:00Z", [1, 2, 3], { each: (appid) => ({ tagIds: appid === 1 ? [6650, 19] : appid === 2 ? [24904] : [19] }) });
  await collection(me.id, "2026-12-01T09:30:00Z", WEEK);
  await db.pool.query(`INSERT INTO tags (language, id, name, read_at) VALUES ('french', 19, 'Action', now()), ('french', 6650, 'Nudité', now())`);
  const appids = async (url: string) => ((await get(url, me.cookies)).body.games as { appid: number }[]).map((g) => g.appid).sort();
  const week = async () => (await get(`/api/weeks/${WEEK}`, me.cookies)).body;
  const tagIds = async () => ((await get(`/api/weeks/${WEEK}/tags`, me.cookies)).body.tags as { id: number }[]).map((t) => t.id).sort();
  const count = async () => (await get("/api/weeks", me.cookies)).body.weeks[0].count;

  expect(await appids(`/api/weeks/${WEEK}/games?category=all`)).toEqual([3]);
  expect(await appids(`/api/weeks/${WEEK}/games?category=all&search=jeu%201`)).toEqual([]);
  expect(await appids(`/api/weeks/${WEEK}/games?category=all&tags=19`)).toEqual([3]);
  const home = await week();
  expect(home.total).toBe(1);
  expect(Object.values(home.leads as Record<string, { appid: number }[]>).flat().map((g) => g.appid).every((a) => a === 3)).toBe(true);
  expect(await tagIds()).toEqual([19]);
  expect(await count()).toBe(1);

  await db.pool.query("UPDATE accounts SET hide_adult = false WHERE id = $1", [me.id]);
  expect(await appids(`/api/weeks/${WEEK}/games?category=all`)).toEqual([1, 2, 3]);
  expect((await week()).total).toBe(3);
  expect(await tagIds()).toEqual([19, 6650]);
  expect(await count()).toBe(3);
});

test("un visiteur lit le catalogue de son pays, sans possédé, ni masqué, ni suivi, et sans jeu adulte", async () => {
  const { listCatalog } = await import("../src/routes/weeks.ts");
  const me = await user("1");
  await catalogRun("2026-11-30", "2026-11-30T10:00:00Z", [1, 2, 3, 4], {
    each: (appid) => ({ tagIds: appid === 4 ? [12095] : [] }),
  });
  await catalogRun("2026-11-30", "2026-11-30T10:00:00Z", [9], { country: "US" });
  await seedLibrary(db.pool, me.id, [2]);
  const visitor = { kind: "visitor" as const, country: "FR" as const, locale: "fr" as const };
  const { games } = await listCatalog(db.pool, visitor, "2026-11-30", 50, "all", {});
  expect(games.map((g) => g.appid).sort()).toEqual([1, 2, 3]);
  expect(games.every((g) => g.followed === false && g.country === "FR")).toBe(true);
});
