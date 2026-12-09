/** Flux d'événements (SSE) : de petits signaux « ceci a changé », jamais de données personnelles. */
import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import type { LiveEvent } from "../events/hub.ts";
import { liveIdOf } from "../events/announce.ts";
import { SessionWatch } from "../events/session-watch.ts";
import { readSession, SESSION_COOKIE } from "../security/sessions.ts";

const PING_MS = 25_000;
/** Au-delà, le flux le plus ancien du compte est fermé. */
export const MAX_STREAMS_PER_ACCOUNT = 20;
/** Flux ouverts en même temps par une adresse sans session. */
export const MAX_ANONYMOUS_PER_IP = 10;

export function eventRoutes(app: FastifyInstance, deps: Deps): void {
  const anonymous = new Map<string, number>();
  const pingMs = deps.livePingMs ?? PING_MS;
  const watch = new SessionWatch({ pool: deps.pool, now: deps.now, ttlMs: pingMs / 2 });
  app.get<{ Querystring: { id?: unknown } }>(
    "/api/events",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const token = request.cookies[SESSION_COOKIE];
      const session = token ? await readSession(deps.pool, token, deps.now()) : null;
      const accountId = session?.accountId ?? null;
      const id = liveIdOf(request) ?? (typeof request.query.id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(request.query.id) ? request.query.id : undefined);

      // Sans session, un client ne garde qu'un petit nombre de flux ouverts.
      if (accountId === null && (anonymous.get(request.ip) ?? 0) >= MAX_ANONYMOUS_PER_IP) {
        return reply.code(429).send({ error: "too_many_requests" });
      }
      if (accountId === null) anonymous.set(request.ip, (anonymous.get(request.ip) ?? 0) + 1);

      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
      });
      const send = (event: string, data: unknown) => raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      let ping: NodeJS.Timeout | null = null;
      let off = () => {};
      let counted = accountId === null;
      const stop = () => {
        if (counted) {
          counted = false;
          const left = (anonymous.get(request.ip) ?? 1) - 1;
          if (left > 0) anonymous.set(request.ip, left); else anonymous.delete(request.ip);
        }
        if (ping) clearInterval(ping);
        ping = null;
        off();
        if (!raw.writableEnded && !raw.destroyed) raw.end();
      };
      send("hello", { serverTime: deps.now().toISOString() });
      off = deps.events.subscribe((event: LiveEvent) => {
        if (event.type === "collected") send("collected", {});
        else send("account", { scope: event.scope });
      }, accountId, { originId: id, onClose: stop });
      if (accountId !== null) deps.events.trim(accountId, MAX_STREAMS_PER_ACCOUNT);
      ping = setInterval(() => {
        raw.write(": ping\n\n");
        // Une session déconnectée, expirée ou supprimée ferme le flux du compte.
        if (accountId !== null && token) {
          void watch.alive(token).then((alive) => { if (!alive) stop(); }).catch(() => undefined);
        }
      }, pingMs);
      ping.unref();
      raw.on("close", stop);
    },
  );
}
