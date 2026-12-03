/** Les appareils connectés du compte : ses sessions ouvertes, avec l'état des notifications de chacune. */
import type { FastifyInstance } from "fastify";
import type { PushDevicesResponse } from "../api.ts";
import type { Deps } from "../app.ts";
import { requireAccount } from "../security/guard.ts";

const idParams = { type: "object", properties: { id: { type: "string", pattern: "^[0-9]{1,15}$" } } };

export function sessionRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  app.put<{ Body: { deviceName: string } }>(
    "/api/session/device",
    { preHandler: signedIn, schema: { body: { type: "object", required: ["deviceName"], additionalProperties: false,
      properties: { deviceName: { type: "string", minLength: 1, maxLength: 80 } } } } },
    async (request) => {
      await pool.query("UPDATE sessions SET device_name = $2, last_seen_at = $3 WHERE token_hash = $1",
        [request.account!.tokenHash, request.body.deviceName, deps.now()]);
      return { ok: true };
    });

  app.get("/api/sessions", { preHandler: signedIn }, async (request): Promise<PushDevicesResponse> => {
    const { rows } = await pool.query(
      `SELECT s.id, COALESCE(s.device_name, p.device_name) AS name, s.token_hash = $2 AS current,
              CASE WHEN p.id IS NULL THEN 'none' WHEN p.enabled THEN 'on' ELSE 'off' END AS notifications,
              s.created_at AS "createdAt", s.last_seen_at AS "lastSeenAt"
       FROM sessions s LEFT JOIN push_subscriptions p ON p.session_hash = s.token_hash
       WHERE s.account_id = $1 AND s.expires_at > $3
       ORDER BY s.id`,
      [request.account!.id, request.account!.tokenHash, deps.now()]);
    return { devices: rows.map((r) => ({ id: Number(r.id), name: r.name, current: r.current, notifications: r.notifications,
      createdAt: r.createdAt.toISOString(), lastSeenAt: r.lastSeenAt?.toISOString() ?? null })) };
  });

  app.patch<{ Params: { id: string }; Body: { enabled: boolean } }>(
    "/api/sessions/:id",
    { preHandler: signedIn, schema: { params: idParams, body: { type: "object", required: ["enabled"],
      additionalProperties: false, properties: { enabled: { type: "boolean" } } } } },
    async (request, reply) => {
      const { rowCount } = await pool.query(
        `UPDATE push_subscriptions p SET enabled = $3 FROM sessions s
         WHERE s.id = $1 AND s.token_hash = p.session_hash AND p.account_id = $2 AND s.account_id = $2`,
        [request.params.id, request.account!.id, request.body.enabled]);
      return rowCount === 0 ? reply.code(404).send({ error: "not_found" }) : { ok: true };
    });

  app.delete<{ Params: { id: string } }>(
    "/api/sessions/:id", { preHandler: signedIn, schema: { params: idParams } },
    async (request, reply) => {
      const { rows: [target] } = await pool.query(
        "SELECT token_hash FROM sessions WHERE id = $1 AND account_id = $2", [request.params.id, request.account!.id]);
      if (!target) return reply.code(404).send({ error: "not_found" });
      // La session de cet appareil se ferme par « Se déconnecter », qui vide aussi l'appareil.
      if (Buffer.compare(target.token_hash, request.account!.tokenHash) === 0) {
        return reply.code(400).send({ error: "invalid_request" });
      }
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [target.token_hash]);
      return { ok: true };
    });
}
