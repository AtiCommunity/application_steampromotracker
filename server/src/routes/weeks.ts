import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { requireAccount } from "../security/guard.ts";
import { weekStart } from "../selection/week.ts";

function isMonday(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const time = Date.parse(`${day}T00:00:00Z`);
  // La relecture écarte les dates impossibles que Date.parse reporterait au mois suivant.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) && weekStart(day) === day;
}

/** Historique du compte connecté : toute requête est filtrée par son identifiant. */
export function weekRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  // La remise minimale actuelle filtre tout l'affichage ; la base, elle, garde tout.
  async function minDiscountOf(id: number): Promise<number> {
    const { rows: [account] } = await pool.query("SELECT min_discount FROM accounts WHERE id = $1", [id]);
    return account.min_discount;
  }

  app.get("/api/weeks", { preHandler: signedIn }, async (request) => {
    const id = request.account!.id;
    const minDiscount = await minDiscountOf(id);
    // Chaque jeu est jugé sur son dernier relevé de la semaine. Une semaine entièrement masquée reste.
    const weeks = await pool.query(
      `WITH latest AS (
         SELECT DISTINCT ON (c.week_start, g.appid) c.week_start, g.discount_pct
         FROM collections c JOIN collection_games g ON g.collection_id = c.id
         WHERE c.account_id = $1 ORDER BY c.week_start, g.appid, c.collected_at DESC, c.id DESC
       )
       SELECT week_start AS "weekStart", count(*) FILTER (WHERE discount_pct >= $2) AS count
       FROM latest GROUP BY week_start ORDER BY week_start DESC`, [id, minDiscount]);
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
    "/api/weeks/:weekStart", { preHandler: signedIn },
    async (request, reply) => {
      const day = request.params.weekStart;
      if (!isMonday(day)) return reply.code(400).send({ error: "invalid_request" });
      // Le dernier relevé de chaque jeu, et ses catégories sur toute la semaine. En tête « Pour vous »,
      // chaque jeu à la place de sa dernière entrée dans cette sélection ; les autres ensuite.
      const { rows } = await pool.query(
        `WITH week AS (
           SELECT id, collected_at, country, row_number() OVER (ORDER BY collected_at DESC, id DESC) AS age
           FROM collections WHERE account_id = $1 AND week_start = $2
         ), seen AS (
           SELECT g.*, w.collected_at, w.country, w.age
           FROM collection_games g JOIN week w ON w.id = g.collection_id
         ), latest AS (
           SELECT DISTINCT ON (appid) * FROM seen ORDER BY appid, age
         ), marks AS (
           SELECT appid, bool_or(is_new) AS is_new, bool_or(for_you) AS for_you,
             bool_or(top_rated) AS top_rated, bool_or(top_discount) AS top_discount,
             min(ARRAY[age, rank]) FILTER (WHERE for_you) AS place
           FROM seen GROUP BY appid
         )
         SELECT appid, name, discount_pct AS "discountPct", final_cents AS "finalCents",
           original_cents AS "originalCents", formatted_price AS "formattedPrice", country,
           image_url AS "imageUrl", review_percent AS "reviewPercent", review_count AS "reviewCount",
           m.is_new AS "isNew", m.for_you AS "forYou", m.top_rated AS "topRated",
           m.top_discount AS "topDiscount", ended_at AS "endedAt", ends_at AS "endsAt",
           collected_at AS "collectedAt"
         FROM latest JOIN marks m USING (appid)
         ORDER BY m.place NULLS LAST, age, rank`, [request.account!.id, day]);
      const { rows: [flags] } = await pool.query(
        `SELECT coalesce(bool_or(ranked), false) AS ranked FROM collections
         WHERE account_id = $1 AND week_start = $2`, [request.account!.id, day]);
      const minDiscount = await minDiscountOf(request.account!.id);
      const shown = rows.filter((game) => game.discountPct >= minDiscount);
      return {
        weekStart: day,
        ranked: flags.ranked as boolean,
        minDiscount,
        hidden: rows.length - shown.length,
        games: shown.map((game) => ({ ...game, storeUrl: `https://store.steampowered.com/app/${game.appid}/` })),
      };
    });
}
