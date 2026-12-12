import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { COUNTRIES, managedCountry } from "../catalog/constants.ts";
import type { Country, GeoResponse, Game, ListCategory, ListResponse, Locale, PriceHistory, PublicHomeResponse, PublicWeeksResponse, TagsResponse } from "../api.ts";
import { adultClause } from "../selection/adult.ts";
import { isMonday, listCatalog, parseListQuery, weekTags } from "./weeks.ts";

/** Remise minimale et nombre de jeux de l'aperçu du visiteur. */
const VISITOR_MIN_DISCOUNT = 50;
const LEADS = { discounts: 30, topRated: 30, news: 20, ending: 30 } as const;
const CACHE_MS = 300_000;
const COUNTRY_LIST = Object.keys(COUNTRIES) as Country[];
/** Les catégories du catalogue entier qui ne demandent aucun compte. */
const PUBLIC_CATEGORIES: readonly ListCategory[] = ["all", "news", "ending", "discounts", "topRated"];
const isCountry = (value: string): value is Country => (COUNTRY_LIST as string[]).includes(value);

/**
 * L'aperçu de l'accueil pour un visiteur sans compte : lecture seule, sans cookie, sans donnée personnelle.
 * Le catalogue d'un pays n'est relevé que s'il a un compte actif : un pays sans relevé retombe sur FR, puis US.
 */
export function publicRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const cache = new Map<string, { until: number; body: PublicHomeResponse }>();

  /** Le pays dont le catalogue est montré (le demandé, sinon FR, sinon US) et sa dernière semaine. */
  async function resolve(country: Country, week?: string) {
    const { rows: counted } = await pool.query("SELECT DISTINCT country FROM catalog_runs");
    const countries = COUNTRY_LIST.filter((c) => counted.some((row) => row.country === c));
    const chosen = [country, "FR", "US"].find((c): c is Country => isCountry(c) && countries.includes(c)) ?? countries[0] ?? country;
    // `week` : une semaine passée demandée ; absente du relevé du pays, elle reste inconnue (`unknown`).
    const { rows: [latest] } = await pool.query(
      `SELECT to_char(max(week_start), 'YYYY-MM-DD') AS week FROM catalog_runs
       WHERE country = $1 AND ($2::date IS NULL OR week_start = $2::date)`, [chosen, week ?? null]);
    return { countries, chosen, weekStart: (latest?.week ?? null) as string | null, unknown: week !== undefined && !latest?.week };
  }

  /** Le pays par défaut d'un visiteur sans réglage gardé : celui de son IP s'il est géré. Aucune IP n'est gardée ni renvoyée. */
  app.get("/api/public/geo", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request): Promise<GeoResponse> => {
    return { country: managedCountry(deps.geo?.country(request.ip)) };
  });

  app.get<{ Querystring: { country?: string; locale?: string; week?: string } }>("/api/public/home", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: { querystring: { type: "object", additionalProperties: false,
      properties: { country: { type: "string", maxLength: 2 }, locale: { type: "string", maxLength: 2 }, week: { type: "string", maxLength: 10 } } } },
  }, async (request, reply) => {
    const { country = "FR", locale = "fr", week } = request.query;
    if (!isCountry(country) || (locale !== "fr" && locale !== "en") || (week !== undefined && !isMonday(week))) {
      return reply.code(400).send({ error: "invalid_request" });
    }
    const now = deps.now().getTime();
    const key = `${country}:${locale}:${week ?? ""}`;
    const kept = cache.get(key);
    if (kept && kept.until > now) return kept.body;

    const { countries, chosen, weekStart, unknown } = await resolve(country, week);
    if (unknown) return reply.code(404).send({ error: "not_found" });
    const viewer = { kind: "visitor" as const, country: chosen, locale: locale as Locale };
    const leads = { discounts: [], topRated: [], news: [], ending: [] } as PublicHomeResponse["leads"];
    if (weekStart) {
      for (const [category, limit] of Object.entries(LEADS) as [keyof typeof LEADS, number][]) {
        const page = await listCatalog(pool, viewer, weekStart, VISITOR_MIN_DISCOUNT, category,
          { limit, activeOnly: true, withTotal: false });
        leads[category] = page.games satisfies Game[];
      }
    }
    const body: PublicHomeResponse = { weekStart, country: chosen, locale: locale as Locale, countries, leads };
    cache.set(key, { until: now + CACHE_MS, body });
    return body;
  });

  const reading = (max = 60) => ({
    config: { rateLimit: { max, timeWindow: "1 minute" } },
    schema: { querystring: { type: "object", additionalProperties: true } },
  });

  /** « Tout » pour un visiteur : le catalogue entier, tous les tris et filtres sauf ceux qui demandent un compte. */
  app.get<{ Querystring: Record<string, unknown> }>("/api/public/games", reading(), async (request, reply) => {
    const { country = "FR", locale = "fr", week, ...rest } = request.query;
    const query = parseListQuery(rest, "discount");
    if (typeof country !== "string" || !isCountry(country) || (locale !== "fr" && locale !== "en")
      || (week !== undefined && (typeof week !== "string" || !isMonday(week)))
      || !query || query.options.sort === "recommended" || !PUBLIC_CATEGORIES.includes(query.category)) {
      return reply.code(400).send({ error: "invalid_request" });
    }
    const { chosen, weekStart, unknown } = await resolve(country, week as string | undefined);
    if (unknown) return reply.code(404).send({ error: "not_found" });
    if (!weekStart) return { total: 0, games: [] } satisfies ListResponse;
    return await listCatalog(pool, { kind: "visitor", country: chosen, locale }, weekStart, 1, query.category, query.options) as ListResponse;
  });

  /** Un seul jeu du catalogue public (la fiche ouverte d'un visiteur vérifie son prix) ; 404 s'il n'est plus listé. */
  app.get<{ Params: { appid: string }; Querystring: { country?: string; locale?: string; week?: string } }>("/api/public/game/:appid", reading(), async (request, reply) => {
    const { country = "FR", locale = "fr", week } = request.query;
    const appid = /^\d{1,10}$/.test(request.params.appid) ? Number(request.params.appid) : 0;
    if (!isCountry(country) || (locale !== "fr" && locale !== "en") || (week !== undefined && !isMonday(week))
      || appid < 1 || appid > 2_147_483_647) return reply.code(400).send({ error: "invalid_request" });
    const { chosen, weekStart, unknown } = await resolve(country, week);
    if (unknown || !weekStart) return reply.code(404).send({ error: "not_found" });
    const { games } = await listCatalog(pool, { kind: "visitor", country: chosen, locale }, weekStart, 1, "all",
      { appid, limit: 1, withTotal: false });
    return games[0] ?? reply.code(404).send({ error: "not_found" });
  });

  app.get<{ Querystring: { country?: string; locale?: string; week?: string } }>("/api/public/tags", reading(), async (request, reply) => {
    const { country = "FR", locale = "fr", week } = request.query;
    if (!isCountry(country) || (locale !== "fr" && locale !== "en") || (week !== undefined && !isMonday(week))) {
      return reply.code(400).send({ error: "invalid_request" });
    }
    const { chosen, weekStart, unknown } = await resolve(country, week);
    if (unknown) return reply.code(404).send({ error: "not_found" });
    if (!weekStart) return { tags: [] } satisfies TagsResponse;
    return weekTags(pool, { kind: "visitor", country: chosen, locale }, weekStart, 1);
  });

  /** L'historique du visiteur : les semaines relevées au pays choisi, avec le nombre de jeux visibles (contenu adulte masqué). */
  app.get<{ Querystring: { country?: string; locale?: string } }>("/api/public/weeks", reading(), async (request, reply) => {
    const { country = "FR", locale = "fr" } = request.query;
    if (!isCountry(country) || (locale !== "fr" && locale !== "en")) return reply.code(400).send({ error: "invalid_request" });
    const { countries, chosen } = await resolve(country);
    const { rows } = await pool.query(
      `SELECT to_char(w.week_start, 'YYYY-MM-DD') AS "weekStart", count(cg.appid)::int AS count
       FROM (SELECT DISTINCT week_start FROM catalog_runs WHERE country = $1) w
         CROSS JOIN (SELECT true AS hide_adult) a
         LEFT JOIN catalog_games cg ON cg.country = $1 AND cg.week_start = w.week_start
           AND NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = cg.appid AND ${adultClause()})
       GROUP BY w.week_start ORDER BY w.week_start DESC`, [chosen]);
    return { country: chosen, locale, countries, weeks: rows } satisfies PublicWeeksResponse;
  });

  /** L'historique de prix d'un jeu au pays choisi, comme celui du compte, sans compte. */
  app.get<{ Params: { appid: string }; Querystring: { country?: string } }>("/api/public/games/:appid/history", reading(), async (request, reply) => {
    const { country = "FR" } = request.query;
    const appid = /^\d{1,10}$/.test(request.params.appid) ? Number(request.params.appid) : 0;
    if (!isCountry(country) || appid < 1 || appid > 2_147_483_647) return reply.code(400).send({ error: "invalid_request" });
    const { chosen } = await resolve(country);
    const { rows } = await pool.query(
      `SELECT to_char(cg.week_start, 'YYYY-MM-DD') AS "weekStart", cg.discount_pct AS "discountPct",
              cg.best_discount_pct AS "bestDiscountPct", cg.final_cents AS "finalCents", cg.original_cents AS "originalCents"
       FROM catalog_games cg
       WHERE cg.country = $1 AND cg.appid = $2
         AND NOT EXISTS (SELECT 1 FROM game_infos i CROSS JOIN (SELECT true AS hide_adult) a WHERE i.appid = cg.appid AND ${adultClause()})
       ORDER BY cg.week_start DESC LIMIT 26`, [chosen, appid]);
    if (rows.length === 0) return reply.code(404).send({ error: "not_found" });
    const points = (rows as PriceHistory["points"]).reverse();
    const lowest = points.reduce((best, p) => (p.finalCents <= best.finalCents ? p : best));
    return { points, lowestCents: lowest.finalCents, lowestWeek: lowest.weekStart, sinceWeek: points[0]!.weekStart } satisfies PriceHistory;
  });
}
