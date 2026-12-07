import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { isAllowedPushEndpoint } from "../push/endpoints.ts";
import { testMessage } from "../push/message.ts";
import { requireAccount } from "../security/guard.ts";

const endpoint = { type: "string", maxLength: 2000 };
const key = { type: "string", pattern: "^[A-Za-z0-9_-]{16,200}={0,2}$" };

const subscriptionBody = {
  type: "object",
  required: ["endpoint", "keys"],
  additionalProperties: false,
  properties: {
    endpoint,
    keys: { type: "object", required: ["p256dh", "auth"], additionalProperties: false,
      properties: { p256dh: key, auth: key } },
    deviceName: { type: "string", minLength: 1, maxLength: 80 },
    // Rafraîchissement automatique : ne réactive pas un appareil désactivé.
    refresh: { type: "boolean" },
  },
};
const endpointBody = { type: "object", required: ["endpoint"], additionalProperties: false, properties: { endpoint } };

export function pushRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  app.get("/api/push/public-key", async () => ({ publicKey: deps.config.vapid.publicKey }));

  app.put<{ Body: { endpoint: string; keys: { p256dh: string; auth: string }; deviceName?: string; refresh?: boolean } }>(
    "/api/push/subscription", { preHandler: signedIn, schema: { body: subscriptionBody } },
    async (request, reply) => {
      const { endpoint, keys, deviceName = null, refresh = false } = request.body;
      if (!isAllowedPushEndpoint(endpoint)) return reply.code(400).send({ error: "unsupported_push_service" });
      // Un navigateur n'a qu'un abonnement : il suit le compte connecté en dernier.
      await pool.query(
        `INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at, device_name, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $6)
         ON CONFLICT (endpoint) DO UPDATE SET account_id = EXCLUDED.account_id,
           session_hash = EXCLUDED.session_hash, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
           device_name = COALESCE(EXCLUDED.device_name, push_subscriptions.device_name),
           last_seen_at = EXCLUDED.last_seen_at,
           enabled = CASE WHEN $8 AND push_subscriptions.account_id = EXCLUDED.account_id
             THEN push_subscriptions.enabled ELSE true END`,
        [request.account!.id, request.account!.tokenHash, endpoint, keys.p256dh, keys.auth, deps.now(), deviceName, refresh]);
      return { ok: true };
    });

  app.delete<{ Body: { endpoint: string } }>(
    "/api/push/subscription", { preHandler: signedIn, schema: { body: endpointBody } },
    async (request) => {
      await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND account_id = $2",
        [request.body.endpoint, request.account!.id]);
      return { ok: true };
    });

  app.post<{ Body: { endpoint: string } }>(
    "/api/push/test",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } }, preHandler: signedIn,
      schema: { body: endpointBody } },
    async (request, reply) => {
      const { rows: [subscription] } = await pool.query(
        "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = $1 AND account_id = $2",
        [request.body.endpoint, request.account!.id]);
      if (!subscription || !isAllowedPushEndpoint(subscription.endpoint)) {
        return reply.code(404).send({ error: "unknown_subscription" });
      }
      const { id, ...target } = subscription;
      const { rows: [account] } = await pool.query("SELECT locale FROM accounts WHERE id = $1", [request.account!.id]);
      const result = await deps.push.send(target, testMessage(account?.locale === "en" ? "en" : "fr"));
      if (result === "gone") await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [id]);
      return { result };
    });
}
