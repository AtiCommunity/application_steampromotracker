/** Flux d'événements (SSE) : de petits signaux « ceci a changé », jamais de données personnelles. */
import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import type { LiveEvent } from "../events/hub.ts";
import { liveIdOf } from "../events/announce.ts";
import { readSession, SESSION_COOKIE } from "../security/sessions.ts";

const PING_MS = 25_000;
/** Au-delà, le flux le plus ancien du compte est fermé. */
export const MAX_STREAMS_PER_ACCOUNT = 5;

export function eventRoutes(app: FastifyInstance, deps: Deps): void {
  app.get<{ Querystring: { id?: unknown } }>(
    "/api/events",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const token = request.cookies[SESSION_COOKIE];
      const session = token ? await readSession(deps.pool, token, deps.now()) : null;
      const accountId = session?.accountId ?? null;
      const id = liveIdOf(request) ?? (typeof request.query.id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(request.query.id) ? request.query.id : undefined);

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
      const stop = () => {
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
      ping = setInterval(() => raw.write(": ping\n\n"), PING_MS);
      ping.unref();
      raw.on("close", stop);
    },
  );
}
