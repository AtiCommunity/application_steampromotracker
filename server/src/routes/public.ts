import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { COUNTRIES } from "../catalog/constants.ts";
import type { Country, Game, Locale, PublicHomeResponse } from "../api.ts";
import { listCatalog } from "./weeks.ts";

/** Remise minimale et nombre de jeux de l'aperçu du visiteur. */
const VISITOR_MIN_DISCOUNT = 50;
const LEADS = { discounts: 30, topRated: 30, news: 20 } as const;
const CACHE_MS = 300_000;
const COUNTRY_LIST = Object.keys(COUNTRIES) as Country[];
const isCountry = (value: string): value is Country => (COUNTRY_LIST as string[]).includes(value);

/**
 * L'aperçu de l'accueil pour un visiteur sans compte : lecture seule, sans cookie, sans donnée personnelle.
 * Le catalogue d'un pays n'est relevé que s'il a un compte actif : un pays sans relevé retombe sur FR, puis US.
 */
export function publicRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const cache = new Map<string, { until: number; body: PublicHomeResponse }>();

  app.get<{ Querystring: { country?: string; locale?: string } }>("/api/public/home", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: { querystring: { type: "object", additionalProperties: false,
      properties: { country: { type: "string", maxLength: 2 }, locale: { type: "string", maxLength: 2 } } } },
  }, async (request, reply) => {
    const { country = "FR", locale = "fr" } = request.query;
    if (!isCountry(country) || (locale !== "fr" && locale !== "en")) return reply.code(400).send({ error: "invalid_request" });
    const now = deps.now().getTime();
    const key = `${country}:${locale}`;
    const kept = cache.get(key);
    if (kept && kept.until > now) return kept.body;

    const { rows: counted } = await pool.query("SELECT DISTINCT country FROM catalog_runs");
    const countries = COUNTRY_LIST.filter((c) => counted.some((row) => row.country === c));
    const chosen = [country, "FR", "US"].find((c): c is Country => isCountry(c) && countries.includes(c)) ?? countries[0] ?? country;
    const { rows: [latest] } = await pool.query(
      "SELECT to_char(max(week_start), 'YYYY-MM-DD') AS week FROM catalog_runs WHERE country = $1", [chosen]);
    const weekStart: string | null = latest?.week ?? null;
    const viewer = { kind: "visitor" as const, country: chosen, locale: locale as Locale };
    const leads = { discounts: [], topRated: [], news: [] } as PublicHomeResponse["leads"];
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
}
