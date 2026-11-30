import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { isAllowedPushEndpoint } from "../push/endpoints.ts";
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
  },
};
const endpointBody = { type: "object", required: ["endpoint"], additionalProperties: false, properties: { endpoint } };

const TEST_MESSAGE = JSON.stringify({
  title: "Soldes Steam",
  body: "Notification de test : les alertes arrivent sur cet appareil.",
  url: "/",
});

export function pushRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  app.get("/api/push/public-key", async () => ({ publicKey: deps.config.vapid.publicKey }));

  app.put<{ Body: { endpoint: string; keys: { p256dh: string; auth: string } } }>(
    "/api/push/subscription", { preHandler: signedIn, schema: { body: subscriptionBody } },
    async (request, reply) => {
      const { endpoint, keys } = request.body;
      if (!isAllowedPushEndpoint(endpoint)) return reply.code(400).send({ error: "unsupported_push_service" });
      // Un navigateur n'a qu'un abonnement : il suit le compte connecté en dernier.
      await pool.query(
        `INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (endpoint) DO UPDATE SET account_id = EXCLUDED.account_id,
           session_hash = EXCLUDED.session_hash, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
        [request.account!.id, request.account!.tokenHash, endpoint, keys.p256dh, keys.auth, deps.now()]);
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
      const result = await deps.push.send(target, TEST_MESSAGE);
      if (result === "gone") await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [id]);
      return { result };
    });
}
