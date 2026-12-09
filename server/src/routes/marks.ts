import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { announce } from "../events/announce.ts";
import { requireAccount } from "../security/guard.ts";
import type { Mark, MarkKind, MarksResponse } from "../api.ts";

const MAX_MARKS = 500;
const MAX_ID = 2_147_483_647;

const markBody = {
  type: "object",
  required: ["mark"],
  additionalProperties: false,
  properties: { mark: { type: "string", enum: ["follow", "hide"] } },
};

/** L'identifiant d'un jeu de l'adresse : un entier de 1 à 2^31-1, sinon `null`. */
function parseAppid(value: string): number | null {
  if (!/^\d{1,10}$/.test(value)) return null;
  const appid = Number(value);
  return appid >= 1 && appid <= MAX_ID ? appid : null;
}

/** Suivis et masquages du compte connecté : toute requête est filtrée par son identifiant. */
export function marksRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  app.get("/api/marks", { preHandler: signedIn }, async (request) => {
    const { rows } = await pool.query(
      "SELECT appid, name, mark FROM game_marks WHERE account_id = $1 ORDER BY name, appid", [request.account!.id]);
    const pick = (mark: MarkKind): Mark[] =>
      rows.filter((r) => r.mark === mark).map((r) => ({ appid: r.appid as number, name: r.name as string }));
    return { follow: pick("follow"), hide: pick("hide") } satisfies MarksResponse;
  });

  app.put<{ Params: { appid: string }; Body: { mark: MarkKind } }>(
    "/api/games/:appid/mark", { preHandler: signedIn, schema: { body: markBody } },
    async (request, reply) => {
      const appid = parseAppid(request.params.appid);
      if (appid === null) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Le verrou du compte sérialise ses ajouts : la limite ne se dépasse pas par deux requêtes à la fois.
        await client.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [id]);
        const { rows: [game] } = await client.query(
          `SELECT cg.name FROM accounts a JOIN catalog_games cg ON cg.country = a.country AND cg.appid = $2
           WHERE a.id = $1 ORDER BY cg.week_start DESC LIMIT 1`, [id, appid]);
        if (!game) {
          await client.query("ROLLBACK");
          return reply.code(404).send({ error: "not_found" });
        }
        const { rows: [count] } = await client.query(
          `SELECT count(*)::int AS total, count(*) FILTER (WHERE appid = $2)::int AS own
           FROM game_marks WHERE account_id = $1`, [id, appid]);
        if (count.own === 0 && count.total >= MAX_MARKS) {
          await client.query("ROLLBACK");
          return reply.code(409).send({ error: "too_many_marks" });
        }
        await client.query(
          `INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (account_id, appid) DO UPDATE SET mark = EXCLUDED.mark, name = EXCLUDED.name`,
          [id, appid, request.body.mark, game.name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      announce(deps.events, request, "marks");
      deps.rescoreSoon(request.account!.id);
      return reply.code(204).send();
    });

  app.delete<{ Params: { appid: string } }>(
    "/api/games/:appid/mark", { preHandler: signedIn },
    async (request, reply) => {
      const appid = parseAppid(request.params.appid);
      if (appid === null) return reply.code(400).send({ error: "invalid_request" });
      await pool.query("DELETE FROM game_marks WHERE account_id = $1 AND appid = $2", [request.account!.id, appid]);
      announce(deps.events, request, "marks");
      deps.rescoreSoon(request.account!.id);
      return reply.code(204).send();
    });
}
