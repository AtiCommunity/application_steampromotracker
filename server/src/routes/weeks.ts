import { loadTagNames } from "../catalog/tags.ts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Deps } from "../app.ts";
import { requireAccount } from "../security/guard.ts";
import { SESSION_COOKIE } from "../security/sessions.ts";
import { plain } from "../selection/search-text.ts";
import { weekStart } from "../selection/week.ts";
import type { AllSort } from "../api.ts";

function isMonday(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const time = Date.parse(`${day}T00:00:00Z`);
  // La relecture écarte les dates impossibles que Date.parse reporterait au mois suivant.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) && weekStart(day) === day;
}

/** Colonnes d'un jeu : son état au catalogue (`cg`), ses avis (`i`) et son dernier relevé (`lr`). */
const GAME_COLUMNS = `cg.appid, cg.name, cg.discount_pct AS "discountPct", cg.final_cents AS "finalCents",
  cg.original_cents AS "originalCents", cg.formatted_price AS "formattedPrice", cg.country,
  i.image_url AS "imageUrl", i.tag_ids AS "tagIds", i.review_percent AS "reviewPercent", i.review_count AS "reviewCount",
  (cg.first_run_id = runs.last_id AND cg.first_run_id > runs.first_id) AS "isNew",
  cg.ended_at AS "endedAt", cg.ends_at AS "endsAt", lr.collected_at AS "collectedAt"`;
const GAME_JOINS = `JOIN game_infos i ON i.appid = cg.appid
  JOIN catalog_runs lr ON lr.id = cg.last_run_id
  CROSS JOIN LATERAL (SELECT min(id) AS first_id, max(id) AS last_id FROM catalog_runs
    WHERE country = cg.country AND week_start = cg.week_start) AS runs`;

type WithTagIds = { appid: number; tagIds: number[] };

const withStoreUrl = <T extends { appid: number }>(game: T) =>
  ({ ...game, storeUrl: `https://store.steampowered.com/app/${game.appid}/` });

const PAGE_SIZE = 50;
const MAX_SEARCH = 100;
const MAX_OFFSET = 10_000_000;

/** Tris de « Tout » : chacun est total, le nom puis l'identifiant départagent. */
const ORDERS: Record<AllSort, string> = {
  discount: "cg.discount_pct DESC, cg.search_name, cg.appid",
  price: "cg.final_cents, cg.search_name, cg.appid",
  reviews: "i.review_percent DESC NULLS LAST, i.review_count DESC, cg.search_name, cg.appid",
  name: "cg.search_name, cg.appid",
};

const likeEscaped = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** Historique du compte connecté : toute requête est filtrée par son identifiant. */
export function weekRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);
  // Une lecture à la fois est peu coûteuse, un bouton spammé l'est moins : 60 par minute et par session.
  const reading = {
    preHandler: signedIn,
    config: { rateLimit: {
      max: 60, timeWindow: "1 minute",
      keyGenerator: (request: FastifyRequest) => request.cookies[SESSION_COOKIE] ?? request.ip,
    } },
  };

  // La remise minimale actuelle filtre tout l'affichage ; la base, elle, garde tout.
  /** Remplace les numéros d'étiquettes par leurs noms dans la langue du compte, dans l'ordre de Steam. */
  async function named<T extends WithTagIds>(id: number, games: T[]) {
    const { rows } = await pool.query("SELECT locale FROM accounts WHERE id = $1", [id]);
    const names = await loadTagNames(pool, rows[0]?.locale === "en" ? "en" : "fr", [...new Set(games.flatMap((g) => g.tagIds))]);
    return games.map(({ tagIds, ...game }) => withStoreUrl({
      ...game, tags: tagIds.flatMap((tag) => names.get(tag) ?? []) }));
  }

  async function minDiscountOf(id: number): Promise<number> {
    const { rows: [account] } = await pool.query("SELECT min_discount FROM accounts WHERE id = $1", [id]);
    return account.min_discount;
  }

  app.get("/api/weeks", reading, async (request) => {
    const id = request.account!.id;
    const minDiscount = await minDiscountOf(id);
    // Chaque jeu est compté une fois par semaine, à son état actuel du catalogue. Une semaine entièrement masquée reste.
    const weeks = await pool.query(
      `WITH weeks AS (
         SELECT DISTINCT week_start FROM collections WHERE account_id = $1
       ), picked AS (
         SELECT DISTINCT ON (c.week_start, g.appid) c.week_start, c.country, g.appid
         FROM collections c JOIN collection_games g ON g.collection_id = c.id
         WHERE c.account_id = $1 ORDER BY c.week_start, g.appid, c.collected_at DESC, c.id DESC
       )
       SELECT w.week_start AS "weekStart", count(cg.appid) FILTER (WHERE cg.discount_pct >= $2) AS count
       FROM weeks w LEFT JOIN picked p ON p.week_start = w.week_start
         LEFT JOIN catalog_games cg ON cg.country = p.country AND cg.week_start = p.week_start AND cg.appid = p.appid
       GROUP BY w.week_start ORDER BY w.week_start DESC`, [id, minDiscount]);
    const { rows: [latest] } = await pool.query(
      `SELECT collected_at, library_read_at, library_stale FROM collections
       WHERE account_id = $1 ORDER BY collected_at DESC, id DESC LIMIT 1`, [id]);
    const { rows: [failure] } = await pool.query(
      `SELECT failed_at AS at, reason FROM collection_failures
       WHERE account_id = $1 ORDER BY failed_at DESC, id DESC LIMIT 1`, [id]);
    return {
      weeks: weeks.rows,
      minDiscount,
      lastSuccessAt: latest?.collected_at ?? null,
      lastFailure: failure && (!latest || failure.at > latest.collected_at) ? failure : null,
      libraryWarning: latest?.library_stale ? { readAt: latest.library_read_at } : null,
    };
  });

  app.get<{ Params: { weekStart: string } }>(
    "/api/weeks/:weekStart", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      if (!isMonday(day)) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      // Les sélections du compte sur la semaine : en tête « Pour vous », chaque jeu à la place de sa dernière
      // entrée dans cette sélection ; les autres ensuite. L'état de chaque jeu est celui du catalogue.
      const { rows } = await pool.query(
        `WITH week AS (
           SELECT id, country, row_number() OVER (ORDER BY collected_at DESC, id DESC) AS age
           FROM collections WHERE account_id = $1 AND week_start = $2
         ), seen AS (
           SELECT g.appid, g.rank, g.for_you, g.top_rated, g.top_discount, w.country, w.age
           FROM collection_games g JOIN week w ON w.id = g.collection_id
         ), latest AS (
           SELECT DISTINCT ON (appid) * FROM seen ORDER BY appid, age
         ), marks AS (
           SELECT appid, bool_or(for_you) AS for_you, bool_or(top_rated) AS top_rated,
             bool_or(top_discount) AS top_discount, min(ARRAY[age, rank]) FILTER (WHERE for_you) AS place
           FROM seen GROUP BY appid
         )
         SELECT ${GAME_COLUMNS}, m.for_you AS "forYou", m.top_rated AS "topRated", m.top_discount AS "topDiscount"
         FROM latest l JOIN marks m USING (appid)
           JOIN catalog_games cg ON cg.country = l.country AND cg.week_start = $2 AND cg.appid = l.appid
           ${GAME_JOINS}
         ORDER BY m.place NULLS LAST, l.age, l.rank`, [id, day]);
      const minDiscount = await minDiscountOf(id);
      const { rows: [last] } = await pool.query(
        `SELECT taste FROM collections WHERE account_id = $1 AND week_start = $2
         ORDER BY collected_at DESC, id DESC LIMIT 1`, [id, day]);
      const shown = rows.filter((game) => game.discountPct >= minDiscount);
      // « À offrir » : les jeux de la dernière bibliothèque lue qui sont en promo dans le pays du compte.
      const { rows: gifts } = await pool.query(
        `SELECT ${GAME_COLUMNS}, false AS "forYou", false AS "topRated", false AS "topDiscount"
         FROM accounts a JOIN libraries lib ON lib.account_id = a.id
           CROSS JOIN LATERAL jsonb_array_elements(lib.games) AS owned(game)
           JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2
             AND cg.appid = (owned.game->>'appid')::int
           ${GAME_JOINS}
         WHERE a.id = $1 AND cg.ended_at IS NULL AND cg.discount_pct >= $3
         ORDER BY cg.discount_pct DESC, cg.name, cg.appid`, [id, day, minDiscount]);
      return {
        weekStart: day,
        ranked: true,
        minDiscount,
        hidden: rows.length - shown.length,
        games: await named(id, shown),
        gifts: await named(id, gifts),
        taste: last?.taste ?? true,
      };
    });

  app.get<{ Params: { weekStart: string }; Querystring: { search?: unknown; sort?: unknown; offset?: unknown } }>(
    "/api/weeks/:weekStart/all", reading,
    async (request, reply) => {
      const day = request.params.weekStart;
      const { search = "", sort = "discount", offset = "0" } = request.query;
      if (!isMonday(day) || typeof search !== "string" || search.length > MAX_SEARCH || search.includes("\u0000")
        || typeof sort !== "string" || !Object.hasOwn(ORDERS, sort)
        || typeof offset !== "string" || !/^\d{1,8}$/.test(offset) || Number(offset) > MAX_OFFSET) {
        return reply.code(400).send({ error: "invalid_request" });
      }
      const id = request.account!.id;
      const minDiscount = await minDiscountOf(id);
      const pattern = `%${likeEscaped(plain(search.trim()))}%`;
      // Le catalogue du pays du compte, sans les jeux de sa dernière bibliothèque.
      const from = `FROM accounts a JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2
         ${GAME_JOINS}
         WHERE a.id = $1 AND cg.discount_pct >= $3 AND cg.search_name LIKE $4 ESCAPE '\\'
           AND NOT EXISTS (
             SELECT 1 FROM libraries lib CROSS JOIN LATERAL jsonb_array_elements(lib.games) AS owned(game)
             WHERE lib.account_id = a.id AND (owned.game->>'appid')::int = cg.appid)`;
      const [page, count] = await Promise.all([
        pool.query(
          `SELECT ${GAME_COLUMNS}, false AS "forYou", false AS "topRated", false AS "topDiscount" ${from}
           ORDER BY ${ORDERS[sort as AllSort]} LIMIT ${PAGE_SIZE} OFFSET $5`,
          [id, day, minDiscount, pattern, Number(offset)]),
        pool.query(`SELECT count(*) AS total ${from}`, [id, day, minDiscount, pattern]),
      ]);
      return { total: count.rows[0].total as number, games: await named(id, page.rows) };
    });
}
