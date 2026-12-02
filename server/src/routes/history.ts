import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { requireAccount } from "../security/guard.ts";
import type { PriceHistory } from "../api.ts";

const MAX_WEEKS = 26;
const MAX_ID = 2_147_483_647;

/** L'historique de prix d'un jeu tel que ce serveur l'a relevé, dans le pays du compte connecté. */
export function historyRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  app.get<{ Params: { appid: string } }>(
    "/api/games/:appid/history", { preHandler: requireAccount(deps) },
    async (request, reply) => {
      const appid = /^\d{1,10}$/.test(request.params.appid) ? Number(request.params.appid) : 0;
      if (appid < 1 || appid > MAX_ID) return reply.code(400).send({ error: "invalid_request" });
      const { rows } = await pool.query(
        `SELECT to_char(cg.week_start, 'YYYY-MM-DD') AS "weekStart", cg.discount_pct AS "discountPct",
                cg.best_discount_pct AS "bestDiscountPct", cg.final_cents AS "finalCents",
                cg.original_cents AS "originalCents"
         FROM accounts a JOIN catalog_games cg ON cg.country = a.country AND cg.appid = $2
         WHERE a.id = $1 ORDER BY cg.week_start DESC LIMIT ${MAX_WEEKS}`, [request.account!.id, appid]);
      if (rows.length === 0) return reply.code(404).send({ error: "not_found" });
      const points = (rows as PriceHistory["points"]).reverse();
      // Le plus bas relevé : le minimum des semaines rendues, la plus récente en cas d'égalité.
      const lowest = points.reduce((best, p) => (p.finalCents <= best.finalCents ? p : best));
      return { points, lowestCents: lowest.finalCents, lowestWeek: lowest.weekStart, sinceWeek: points[0]!.weekStart } satisfies PriceHistory;
    });
}
