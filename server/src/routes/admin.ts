/** Statistiques et modération : réservées aux appareils autorisés par un lien à usage unique (404 pour tous les autres). */
import type { FastifyInstance } from "fastify";
import type { AdminDevice } from "../api.ts";
import type { Deps } from "../app.ts";
import { disableAccount, enableAccount } from "../accounts/accounts.ts";
import { ADMIN_COOKIE, ADMIN_COOKIE_OPTIONS, DEVICE_DAYS, redeemAdminLink, requireAdmin } from "../stats/access.ts";
import { accountDetail, accounts, overview } from "../stats/queries.ts";

const idParams = { type: "object", properties: { id: { type: "string", pattern: "^[0-9]{1,15}$" } } };

export function adminRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, now } = deps;
  const admin = requireAdmin(deps);
  const hostOnly = deps.config.adminOrigin ? new URL(deps.config.adminOrigin).host : null;
  const limited = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

  app.get("/api/admin/me", { preHandler: admin }, async () => ({ ok: true }));

  app.post<{ Body: { token: string; label?: string } }>(
    "/api/admin/enter",
    { ...limited, schema: { body: { type: "object", required: ["token"], additionalProperties: false,
      properties: { token: { type: "string", maxLength: 100 }, label: { type: "string", maxLength: 80 } } } } },
    async (request, reply) => {
      if (hostOnly && request.headers.host !== hostOnly) return reply.code(404).send({ error: "not_found" });
      const device = await redeemAdminLink(pool, request.body.token, request.body.label ?? null, now(), request.cookies[ADMIN_COOKIE]);
      if (!device) return reply.code(404).send({ error: "not_found" });
      reply.setCookie(ADMIN_COOKIE, device, { ...ADMIN_COOKIE_OPTIONS, maxAge: DEVICE_DAYS * 86_400 });
      return { ok: true };
    });

  app.post("/api/admin/leave", { preHandler: admin }, async (request, reply) => {
    await pool.query("DELETE FROM admin_devices WHERE token_hash = $1", [request.adminDeviceHash]);
    reply.clearCookie(ADMIN_COOKIE, ADMIN_COOKIE_OPTIONS);
    return { ok: true };
  });

  app.get<{ Querystring: { days?: string } }>(
    "/api/admin/overview",
    { preHandler: admin, schema: { querystring: { type: "object", properties: { days: { type: "string", enum: ["7", "30", "90"] } } } } },
    async (request) => overview(pool, now(), Number(request.query.days ?? 30)));

  app.get<{ Querystring: { country?: string; day?: string } }>(
    "/api/admin/accounts",
    { preHandler: admin, schema: { querystring: { type: "object", properties: {
      country: { type: "string", pattern: "^[A-Z]{2}$" }, day: { type: "string", pattern: "^\\d{4}-\\d\\d-\\d\\d$" } } } } },
    async (request) => ({ accounts: await accounts(pool, now(), request.query) }));

  app.get<{ Params: { id: string } }>("/api/admin/accounts/:id", { preHandler: admin, schema: { params: idParams } },
    async (request, reply) => (await accountDetail(pool, now(), Number(request.params.id))) ?? reply.code(404).send({ error: "not_found" }));

  for (const [action, run] of [["disable", (id: number) => disableAccount(pool, id, now())], ["enable", (id: number) => enableAccount(pool, id)]] as const) {
    app.post<{ Params: { id: string } }>(`/api/admin/accounts/:id/${action}`, { preHandler: admin, schema: { params: idParams } },
      async (request, reply) => ((await run(Number(request.params.id))) ? { ok: true } : reply.code(404).send({ error: "not_found" })));
  }

  app.get("/api/admin/devices", { preHandler: admin }, async (request) => {
    const { rows } = await pool.query(
      `SELECT id, label, created_at, last_seen_at, token_hash = $2 AS current FROM admin_devices WHERE expires_at > $1 ORDER BY id`,
      [now(), request.adminDeviceHash]);
    return { devices: rows.map((r): AdminDevice => ({ id: Number(r.id), label: r.label, createdAt: r.created_at.toISOString(),
      lastSeenAt: r.last_seen_at?.toISOString() ?? null, current: r.current })) };
  });

  app.delete<{ Params: { id: string } }>("/api/admin/devices/:id", { preHandler: admin, schema: { params: idParams } },
    async (request, reply) => {
      const { rowCount } = await pool.query("DELETE FROM admin_devices WHERE id = $1", [request.params.id]);
      return rowCount === 0 ? reply.code(404).send({ error: "not_found" }) : { ok: true };
    });
}
