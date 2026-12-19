import { loadGameNames, noteLanguage } from "../catalog/game-names.ts";
import { loadTagNames } from "../catalog/tags.ts";
import { recordTagFilter } from "../collect/desires-store.ts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import type { Deps } from "../app.ts";
import { requireAccount } from "../security/guard.ts";
import { DISCOUNT_MIN_PERCENT, DISCOUNT_MIN_REVIEWS } from "../selection/ranking-rules.ts";
import { adultClause } from "../selection/adult.ts";
import { plain } from "../selection/search-text.ts";
import { weekStart } from "../selection/week.ts";
import { toLocale } from "../locales.ts";
import type { Country, Game, HomeResponse, ListCategory, Locale, ListDirection, ListSort, TagsResponse, WeekResponse, WeeksResponse } from "../api.ts";
import { readProfile } from "./me.ts";

export function isMonday(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const time = Date.parse(`${day}T00:00:00Z`);
  // La relecture écarte les dates impossibles que Date.parse reporterait au mois suivant.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) && weekStart(day) === day;
}

/** Seules ces catégories sont classées par les goûts du compte : seules elles disent pourquoi un jeu est proposé. */
const REASON_CATEGORIES: readonly ListCategory[] = ["forYou", "all"];

/** Colonnes d'un jeu : son état au catalogue (`cg`), ses avis (`i`) et son dernier relevé (`lr`). */
const GAME_COLUMNS = (category: ListCategory) => `cg.appid, cg.name, cg.discount_pct AS "discountPct", cg.final_cents AS "finalCents",
  cg.original_cents AS "originalCents", cg.formatted_price AS "formattedPrice", cg.country,
  i.image_url AS "imageUrl", i.tag_ids AS "tagIds", i.review_percent AS "reviewPercent", i.review_count AS "reviewCount",
  (cg.first_run_id = runs.last_id AND cg.first_run_id > runs.first_id) AS "isNew",
  cg.ended_at AS "endedAt", cg.ends_at AS "endsAt", lr.collected_at AS "collectedAt",
  EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = a.id AND m.appid = cg.appid AND m.mark = 'follow') AS "followed",
  ${OWNED} AS "owned",
  ${REASON_CATEGORIES.includes(category)
    ? `(SELECT json_build_object('kind', sr.reason_kind, 'appid', sr.reason_appid, 'name', sr.reason_name) FROM account_scores sr
       WHERE sr.account_id = a.id AND sr.week_start = cg.week_start AND sr.appid = cg.appid
         AND sr.reason_name IS NOT NULL AND sr.reason_kind <> 'taste')`
    : "NULL::json"} AS "reason"`;
const GAME_JOINS = `JOIN game_infos i ON i.appid = cg.appid
  JOIN catalog_runs lr ON lr.id = cg.last_run_id
  CROSS JOIN LATERAL (SELECT min(id) AS first_id, max(id) AS last_id FROM catalog_runs
    WHERE country = cg.country AND week_start = cg.week_start) AS runs`;

type WithTagIds = { appid: number; name: string; tagIds: number[]; reason?: Game["reason"] | null };

const withStoreUrl = <T extends { appid: number }>(game: T) =>
  ({ ...game, storeUrl: `https://store.steampowered.com/app/${game.appid}/` });

const PAGE_SIZE = 50;
const MAX_SEARCH = 100;
const MAX_OFFSET = 20_000;
const MAX_ID = 2_147_483_647;
const MAX_TAGS = 3;

const SORTS: readonly ListSort[] = ["recommended", "discount", "price", "reviews", "remaining", "added", "name"];
const CATEGORIES: readonly ListCategory[] = ["forYou", "topRated", "discounts", "news", "ending", "gifts", "all", "followed", "wishlist"];
/** Jeux de chaque catégorie montrés sur l'accueil de la semaine. */
const LEADS = { forYou: 31, topRated: 30, discounts: 30, news: 20, ending: 30, gifts: 30, wishlist: 30, followed: 30 } as const;

/** Un jeu de la bibliothèque la plus récente du compte. */
const OWNED = `EXISTS (SELECT 1 FROM libraries lib CROSS JOIN LATERAL jsonb_array_elements(lib.games) AS owned(game)
  WHERE lib.account_id = a.id AND (owned.game->>'appid')::int = cg.appid)`;

/** Ce qui fait chaque catégorie : ses jeux (`where`, `join`) et son ordre « recommandé » (les promos finies à la fin).
 * `owned` : vrai, seuls les jeux du compte ; faux, jamais les siens ; null, sans égard à la bibliothèque. */
const RULES: Record<ListCategory, { join?: string; where?: string; order: string; owned: boolean | null }> = {
  forYou: {
    join: "JOIN account_scores s ON s.account_id = a.id AND s.week_start = cg.week_start AND s.appid = cg.appid",
    order: "s.score DESC, cg.discount_pct DESC, cg.appid", owned: false,
  },
  topRated: { where: "i.quality > 0", order: "i.quality DESC, cg.discount_pct DESC, cg.appid", owned: false },
  discounts: {
    where: `i.review_count >= ${DISCOUNT_MIN_REVIEWS} AND i.review_percent >= ${DISCOUNT_MIN_PERCENT}`,
    order: "cg.discount_pct DESC, i.quality DESC, cg.appid", owned: false,
  },
  news: {
    // Les derniers jeux ajoutés au catalogue, les plus récents d'abord : la rubrique ne se vide jamais
    // (le badge « Nouveau » `isNew`, lui, garde son sens strict : apparu au tout dernier relevé).
    where: "cg.ended_at IS NULL",
    order: "cg.first_run_id DESC, cg.discount_pct DESC, i.quality DESC, cg.appid", owned: false,
  },
  // Les promos qui se terminent dans moins de 3 jours (comme le badge « Se termine bientôt »), la plus proche d'abord.
  ending: {
    where: "cg.ended_at IS NULL AND cg.ends_at > now() AND cg.ends_at <= now() + interval '3 days'",
    order: "cg.ends_at, cg.discount_pct DESC, i.quality DESC, cg.appid", owned: false,
  },
  gifts: { where: "cg.ended_at IS NULL", order: "cg.discount_pct DESC, cg.search_name, cg.appid", owned: true },
  // « Tout » montre aussi les jeux du compte (marqués « Possédé »), classés comme les autres.
  // « Tout » classé par les goûts du compte quand il en a (sans score, les jeux suivent, par remise).
  all: {
    join: "LEFT JOIN account_scores s ON s.account_id = a.id AND s.week_start = cg.week_start AND s.appid = cg.appid",
    order: "s.score DESC NULLS LAST, cg.discount_pct DESC, cg.search_name, cg.appid", owned: null,
  },
  // Un jeu suivi à la main reste visible même possédé (DLC, cadeau) : le compte l'a choisi.
  followed: {
    where: `cg.ended_at IS NULL AND EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = a.id AND m.appid = cg.appid AND m.mark = 'follow')`,
    order: "cg.discount_pct DESC, cg.search_name, cg.appid", owned: null,
  },
  // Une envie déjà possédée reste visible : la liste dit ce que le compte a voulu.
  wishlist: {
    where: "cg.appid = ANY(COALESCE((SELECT w.appids FROM wishlists w WHERE w.account_id = a.id), '{}'))",
    order: "cg.discount_pct DESC, cg.search_name, cg.appid", owned: null,
  },
};

/** Le compte a masqué ce jeu : il n'apparaît dans aucune liste, aucun total. */
const HIDDEN = `EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = a.id AND m.appid = cg.appid AND m.mark = 'hide')`;

/** Tris au choix : chacun est total, le nom puis l'identifiant départagent. */
const ORDERS: Record<Exclude<ListSort, "recommended">, (direction: ListDirection) => string> = {
  discount: (d) => `cg.discount_pct ${d}, cg.search_name, cg.appid`,
  price: (d) => `cg.final_cents ${d}, cg.search_name, cg.appid`,
  // Sans avis : toujours en dernier.
  reviews: (d) => `i.review_percent ${d} NULLS LAST, i.review_count ${d}, cg.search_name, cg.appid`,
  // Temps restant avant la fin de la remise : les remises terminées toujours en dernier.
  remaining: (d) => `(cg.ended_at IS NOT NULL OR cg.ends_at <= now()), cg.ends_at ${d} NULLS LAST, cg.search_name, cg.appid`,
  name: (d) => `cg.search_name ${d}, cg.appid`,
  // Date d'ajout au catalogue de la semaine : les plus récents d'abord.
  added: (d) => `cg.first_run_id ${d}, cg.search_name, cg.appid`,
};
const NATURAL: Record<Exclude<ListSort, "recommended">, ListDirection> = { discount: "desc", price: "asc", reviews: "desc", remaining: "asc", added: "desc", name: "asc" };
const DIRECTIONS: readonly ListDirection[] = ["asc", "desc"];

/** Première lettre demandée : « a » à « z », « 0-9 » pour un chiffre, « # » pour tout autre début (symbole, autre alphabet). */
const LETTER = /^(?:[A-Za-z]|0-9|#)$/;
function letterClause(letter: string): string {
  if (letter === "") return "";
  if (letter === "0-9") return " AND cg.search_name ~ '^[0-9]'";
  if (letter === "#") return " AND cg.search_name !~ '^[a-z0-9]'";
  // Validée par LETTER : une seule lettre ascii.
  return ` AND cg.search_name LIKE '${letter.toLowerCase()}%'`;
}

/** Les jeux qui portent toutes ces étiquettes ; les identifiants sont des entiers validés, jamais du texte brut. */
export function tagsClause(ids: number[]): string {
  if (ids.length === 0) return "";
  if (!ids.every((id) => Number.isSafeInteger(id) && id >= 0 && id <= MAX_ID)) throw new Error("identifiant d'étiquette invalide");
  return ` AND i.tag_ids @> ARRAY[${ids.join(",")}]::int[]`;
}

/** Les jeux dont le prix final ne dépasse pas ce montant, en centimes du pays. */
export function priceClause(maxPrice: number | undefined): string {
  if (maxPrice === undefined) return "";
  if (!Number.isSafeInteger(maxPrice) || maxPrice < 1 || maxPrice > MAX_ID) throw new Error("prix maximum invalide");
  return ` AND cg.final_cents <= ${maxPrice}`;
}

/** Une liste de 1 à 3 identifiants d'étiquettes séparés par des virgules ; `null` si elle est mal formée. */
function parseTags(value: string): number[] | null {
  const parts = value.split(",");
  if (parts.length > MAX_TAGS || !parts.every((part) => /^\d{1,9}$/.test(part))) return null;
  return parts.map(Number);
}

const likeEscaped = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** Qui lit le catalogue : un compte (sa bibliothèque, ses marques) ou un visiteur (un pays, rien de personnel). */
export type Viewer = { kind: "account"; id: number } | { kind: "visitor"; country: Country; locale: Locale };

export interface ListOptions {
  search?: string; letter?: string; sort?: ListSort; direction?: ListDirection; offset?: number; limit?: number;
  /** Accueil : aucune rubrique ne montre de jeu possédé (sauf « À offrir », faite pour eux). */
  hideOwned?: boolean;
  activeOnly?: boolean; withTotal?: boolean; tagIds?: number[]; maxPrice?: number;
  /** Un seul jeu (la fiche ouverte) : entier déjà vérifié. */
  appid?: number;
}

/** Remplace les numéros d'étiquettes par leurs noms dans la langue du lecteur, dans l'ordre de Steam. */
async function named<T extends WithTagIds>(pool: pg.Pool, viewer: Viewer, games: T[]) {
  let locale: Locale = viewer.kind === "visitor" ? viewer.locale : "fr";
  if (viewer.kind === "account") {
    const { rows } = await pool.query("SELECT locale FROM accounts WHERE id = $1", [viewer.id]);
    locale = toLocale(rows[0]?.locale);
  }
  const names = await loadTagNames(pool, locale, [...new Set(games.flatMap((g) => g.tagIds))]);
  await noteLanguage(pool, locale, new Date());
  const gameNames = await loadGameNames(pool, locale, games.map((g) => g.appid));
  return games.map(({ tagIds, reason, ...game }) => withStoreUrl({
    ...game, name: gameNames.get(game.appid) ?? game.name, tags: tagIds.flatMap((tag) => names.get(tag) ?? []), ...(reason ? { reason } : {}) }));
}

/**
 * Une page d'une catégorie : le catalogue de la semaine au pays du lecteur, filtré et classé par le serveur.
 * Un visiteur est un « compte » sans identifiant : rien n'est possédé, masqué ni suivi.
 */
export async function listCatalog(pool: pg.Pool, viewer: Viewer, day: string, minDiscount: number,
  category: ListCategory, options: ListOptions): Promise<{ total: number | null; games: Game[] }> {
  const { search = "", letter = "", sort = "recommended", direction, offset = 0, limit = PAGE_SIZE, activeOnly = false, hideOwned = false, withTotal = true, tagIds = [], maxPrice, appid } = options;
  const rule = RULES[category];
  const pattern = `%${likeEscaped(plain(search.trim()))}%`;
  const order = sort === "recommended" ? `(cg.ended_at IS NOT NULL), ${rule.order}` : ORDERS[sort](direction ?? NATURAL[sort]);
  const source = viewer.kind === "account" ? "accounts a" : "(SELECT NULL::int AS id, $1::text AS country, true AS hide_adult) a";
  const who = viewer.kind === "account" ? "a.id = $1" : "TRUE";
  const first = viewer.kind === "account" ? viewer.id : viewer.country;
  const from = `FROM ${source} JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2
     ${GAME_JOINS} ${rule.join ?? ""}
     WHERE ${who} AND cg.discount_pct >= $3 AND cg.search_name LIKE $4 ESCAPE '\\'
       AND NOT ${HIDDEN} AND NOT ${adultClause()} AND ${rule.owned === null ? (hideOwned ? `NOT ${OWNED}` : "TRUE") : `${rule.owned ? "" : "NOT "}${OWNED}`}${letterClause(letter)}${tagsClause(tagIds)}${priceClause(maxPrice)}${appid === undefined ? "" : ` AND cg.appid = ${Math.trunc(appid)}`}${rule.where ? ` AND ${rule.where}` : ""}${activeOnly ? " AND cg.ended_at IS NULL AND (cg.ends_at IS NULL OR cg.ends_at > now())" : ""}`;
  // Le total vient de la même lecture que la page (fenêtre `count(*) OVER ()`) : la recherche n'est faite qu'une fois.
  // Une page au-delà de la fin ne rend aucune ligne, donc pas de total : lui seul relit alors le catalogue.
  const page = await pool.query(
    `SELECT ${GAME_COLUMNS(category)}${withTotal ? ", count(*) OVER ()::int AS \"__total\"" : ""} ${from} ORDER BY ${order} LIMIT ${limit} OFFSET $5`,
    [first, day, minDiscount, pattern, offset]);
  let total: number | null = null;
  if (withTotal) {
    total = page.rows.length ? page.rows[0].__total as number
      : (await pool.query(`SELECT count(*)::int AS total ${from}`, [first, day, minDiscount, pattern])).rows[0].total as number;
  }
  const rows = page.rows.map(({ __total, ...row }) => row);
  return { total, games: await named(pool, viewer, rows) as Game[] };
}

/** Les paramètres d'une page de liste, vérifiés ; `null` si l'un d'eux est mal formé. */
export function parseListQuery(query: { category?: unknown; search?: unknown; letter?: unknown; sort?: unknown; dir?: unknown; offset?: unknown; tags?: unknown; maxPrice?: unknown },
  defaultSort: ListSort): { category: ListCategory; options: ListOptions } | null {
  const { category = "all", search = "", letter = "", sort = defaultSort, dir, offset = "0", tags, maxPrice } = query;
  const tagIds = tags === undefined ? [] : typeof tags === "string" ? parseTags(tags) : null;
  if (typeof search !== "string" || search.length > MAX_SEARCH || search.includes("\u0000")
    || typeof letter !== "string" || (letter !== "" && !LETTER.test(letter))
    || typeof category !== "string" || !CATEGORIES.includes(category as ListCategory)
    || typeof sort !== "string" || !SORTS.includes(sort as ListSort)
    || (dir !== undefined && (typeof dir !== "string" || !DIRECTIONS.includes(dir as ListDirection)))
    || typeof offset !== "string" || !/^\d{1,8}$/.test(offset) || Number(offset) > MAX_OFFSET
    || tagIds === null
    || (maxPrice !== undefined && (typeof maxPrice !== "string" || !/^\d{1,9}$/.test(maxPrice) || Number(maxPrice) < 1))) {
    return null;
  }
  return { category: category as ListCategory, options: { search, letter, sort: sort as ListSort,
    direction: dir as ListDirection | undefined, offset: Number(offset), tagIds,
    maxPrice: maxPrice === undefined ? undefined : Number(maxPrice) } };
}

/** Toutes les étiquettes présentes parmi les jeux visibles de la semaine au pays du lecteur (remise minimale comprise). */
export async function weekTags(pool: pg.Pool, viewer: Viewer, day: string, minDiscount: number): Promise<TagsResponse> {
  const source = viewer.kind === "account" ? "accounts a" : "(SELECT NULL::int AS id, $1::text AS country, true AS hide_adult) a";
  const who = viewer.kind === "account" ? "a.id = $1" : "TRUE";
  const first = viewer.kind === "account" ? viewer.id : viewer.country;
  const { rows } = await pool.query(
    `SELECT t.tag_id AS id, count(*)::int AS count
     FROM ${source}
       JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2 AND cg.discount_pct >= $3
       JOIN game_infos i ON i.appid = cg.appid
       CROSS JOIN LATERAL unnest(i.tag_ids) AS t(tag_id)
     WHERE ${who} AND NOT ${HIDDEN} AND NOT ${adultClause()}
     GROUP BY t.tag_id`, [first, day, minDiscount]);
  let locale: Locale = viewer.kind === "visitor" ? viewer.locale : "fr";
  if (viewer.kind === "account") {
    const { rows: [account] } = await pool.query("SELECT locale FROM accounts WHERE id = $1", [viewer.id]);
    locale = toLocale(account?.locale);
  }
  const names = await loadTagNames(pool, locale, rows.map((r) => r.id as number));
  // Une étiquette sans nom connu n'est pas montrée ; le tri se fait après les noms. Aucune coupe : le sélecteur a sa recherche.
  const tags = rows.flatMap((r) => names.has(r.id) ? [{ id: r.id as number, name: names.get(r.id)!, count: r.count as number }] : [])
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id));
  return { tags };
}

/** Historique du compte connecté : toute requête est filtrée par son identifiant. */
export function weekRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);
  // Une lecture à la fois est peu coûteuse, un bouton spammé l'est moins : 60 par minute et par compte.
  // La clé est l'identifiant du compte, connu seulement une fois la session validée (hook « preHandler », après `signedIn`) :
  // le cookie brut n'est jamais une clé, car n'importe qui peut en inventer à volonté (mémoire du limiteur et contournement).
  // En amont, une limite par adresse, plus large (réseaux partagés), borne les requêtes sans session valide.
  // `createRateLimit` (et non `rateLimit`) : le second limiteur de la route ne doit pas être ignoré comme déjà passé.
  const addressLimit = app.createRateLimit({ max: 600, timeWindow: "1 minute", keyGenerator: (request: FastifyRequest) => request.ip });
  const perAddress = async (request: FastifyRequest, reply: FastifyReply) => {
    const state = await addressLimit(request);
    if (!state.isAllowed && state.isExceeded) return reply.code(429).header("retry-after", state.ttlInSeconds).send({ error: "too_many_requests" });
  };
  const reading = {
    onRequest: perAddress,
    preHandler: signedIn,
    config: { rateLimit: {
      max: 60, timeWindow: "1 minute", hook: "preHandler" as const, cache: 10_000,
      keyGenerator: (request: FastifyRequest) => request.account ? `account:${request.account.id}` : request.ip,
    } },
  };

  // La remise minimale actuelle filtre tout l'affichage ; la base, elle, garde tout.
  async function minDiscountOf(id: number): Promise<number> {
    const { rows: [account] } = await pool.query("SELECT min_discount FROM accounts WHERE id = $1", [id]);
    return account.min_discount;
  }

  /** La liste des semaines du compte et l'état de sa collecte. */
  async function readWeeks(id: number): Promise<WeeksResponse> {
    const minDiscount = await minDiscountOf(id);
    // Chaque jeu est compté une fois par semaine, à son état actuel du catalogue. Une semaine entièrement masquée reste.
    const weeks = await pool.query(
      `SELECT w.week_start AS "weekStart", count(cg.appid) AS count
       FROM (SELECT DISTINCT week_start FROM collections WHERE account_id = $1) w
         JOIN accounts a ON a.id = $1
         LEFT JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = w.week_start
           AND cg.discount_pct >= $2 AND NOT ${HIDDEN}
           AND NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = cg.appid AND ${adultClause()})
       GROUP BY w.week_start ORDER BY w.week_start DESC`, [id, minDiscount]);
    const { rows: [latest] } = await pool.query(
      `SELECT collected_at, library_read_at, library_stale FROM collections
       WHERE account_id = $1 ORDER BY collected_at DESC, id DESC LIMIT 1`, [id]);
    const { rows: [failure] } = await pool.query(
      `SELECT failed_at AS at, reason FROM collection_failures
       WHERE account_id = $1 ORDER BY failed_at DESC, id DESC LIMIT 1`, [id]);
    const { rows: [catalog] } = await pool.query(
      `SELECT EXISTS (SELECT 1 FROM catalog_runs r JOIN accounts a ON a.country = r.country WHERE a.id = $1) AS ready`, [id]);
    return {
      weeks: weeks.rows,
      minDiscount,
      lastSuccessAt: latest?.collected_at ?? null,
      catalogReady: catalog.ready,
      lastFailure: failure && (!latest || failure.at > latest.collected_at) ? failure : null,
      libraryWarning: latest?.library_stale ? { readAt: latest.library_read_at } : null,
    };
  }

  app.get("/api/weeks", reading, async (request) => readWeeks(request.account!.id));

  /** Une page d'une catégorie : le catalogue de la semaine au pays du compte, filtré et classé par le serveur. */
  const listGames = (id: number, day: string, minDiscount: number, category: ListCategory, options: ListOptions) =>
    listCatalog(pool, { kind: "account", id }, day, minDiscount, category, options);

  /** L'accueil d'une semaine : ses compteurs et les premiers jeux de chaque catégorie. */
  async function readWeek(id: number, day: string): Promise<WeekResponse> {
    const minDiscount = await minDiscountOf(id);
    const { rows: [last] } = await pool.query(
      `SELECT taste, wishlist_state FROM collections WHERE account_id = $1 AND week_start = $2
       ORDER BY collected_at DESC, id DESC LIMIT 1`, [id, day]);
    // Les jeux que le filtre garde, et ceux qu'il masque ; ceux du compte en font partie (« Tout » les montre).
    const { rows: [counts] } = await pool.query(
      `SELECT count(*) FILTER (WHERE cg.discount_pct >= $3)::int AS total,
              count(*) FILTER (WHERE cg.discount_pct < $3)::int AS hidden
       FROM accounts a JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2
       WHERE a.id = $1 AND NOT ${HIDDEN}
         AND NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = cg.appid AND ${adultClause()})`, [id, day, minDiscount]);
    const leads = Object.fromEntries(await Promise.all(Object.entries(LEADS).map(async ([category, limit]) =>
      [category, (await listGames(id, day, minDiscount, category as ListCategory,
        { limit, activeOnly: true, hideOwned: true, withTotal: false })).games]))) as WeekResponse["leads"];
    return { weekStart: day, minDiscount, total: counts.total, hidden: counts.hidden, taste: last?.taste ?? true,
      wishlistState: last?.wishlist_state ?? "none", leads } satisfies WeekResponse;
  }

  app.get<{ Params: { weekStart: string } }>(
    "/api/weeks/:weekStart", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      if (!isMonday(day)) return reply.code(400).send({ error: "invalid_request" });
      return readWeek(request.account!.id, day);
    });

  /** À l'arrivée : le profil, la liste des semaines et la plus récente, en un seul appel. */
  app.get("/api/home", reading, async (request) => {
    const id = request.account!.id;
    const [profile, weeks] = await Promise.all([readProfile(pool, id), readWeeks(id)]);
    const latest = weeks.weeks[0]?.weekStart;
    return { profile, weeks, week: latest ? await readWeek(id, latest) : null } satisfies HomeResponse;
  });

  app.get<{ Params: { weekStart: string }; Querystring: { category?: unknown; search?: unknown; letter?: unknown; sort?: unknown; dir?: unknown; offset?: unknown; tags?: unknown; maxPrice?: unknown } }>(
    "/api/weeks/:weekStart/games", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      const query = parseListQuery(request.query, "recommended");
      if (!isMonday(day) || !query) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      // Un filtre d'étiquettes dans « Tout » dit ce que le compte cherche : noté une fois par recherche (pas par page).
      if (query.options.tagIds?.length && !query.options.offset) {
        await recordTagFilter(pool, id, query.options.tagIds, deps.now()).catch(() => undefined);
      }
      return listGames(id, day, await minDiscountOf(id), query.category, query.options);
    });

  /** Un seul jeu, tel que le compte le voit dans ses listes (la fiche ouverte vérifie son prix) ; 404 s'il n'est plus listé. */
  app.get<{ Params: { weekStart: string; appid: string } }>(
    "/api/weeks/:weekStart/game/:appid", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      const appid = /^\d{1,10}$/.test(request.params.appid) ? Number(request.params.appid) : 0;
      if (!isMonday(day) || appid < 1 || appid > 2_147_483_647) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      const { games } = await listGames(id, day, await minDiscountOf(id), "all", { appid, limit: 1, withTotal: false });
      return games[0] ?? reply.code(404).send({ error: "not_found" });
    });

  /** Toutes les étiquettes présentes parmi les jeux de la semaine que le compte peut voir (remise minimale comprise). */
  app.get<{ Params: { weekStart: string } }>(
    "/api/weeks/:weekStart/tags", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      if (!isMonday(day)) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      return weekTags(pool, { kind: "account", id }, day, await minDiscountOf(id));
    });
}
