import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type pg from "pg";
import type { Config } from "./config.ts";
import type { PushSender } from "./push/send.ts";
import { authRoutes } from "./routes/auth.ts";
import { meRoutes } from "./routes/me.ts";
import { weekRoutes } from "./routes/weeks.ts";
import { sameOriginGuard } from "./security/guard.ts";
import type { FetchLike, JsonGetter } from "./steam/http.ts";

export interface Deps {
  config: Config;
  pool: pg.Pool;
  http: JsonGetter;
  fetch: FetchLike;
  push: PushSender;
  collectSoon(accountId: number): void;
  now(): Date;
  logStream?: { write(line: string): void };
}

// La chaîne de requête peut porter des secrets (retour de Steam) : seul le chemin est journalisé.
const pathOf = (url: string) => url.split("?")[0]!;

// La première ligne d'une pile reprend le message, qui peut contenir une donnée secrète.
const frames = (error: Error) => (error.stack ?? "").split("\n").filter((l) => l.startsWith("    at ")).join("\n");

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: "info",
      stream: deps.logStream ?? process.stdout,
      serializers: {
        req: (request) => ({ method: request.method, url: pathOf(request.url) }),
        res: (reply) => ({ statusCode: reply.statusCode }),
      },
    },
    // Seul un intermédiaire du réseau privé (Caddy) peut annoncer l'adresse du visiteur.
    trustProxy: "loopback,uniquelocal",
    bodyLimit: 16 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.validation) return reply.code(400).send({ error: "invalid_request" });
    const status = error.statusCode ?? 500;
    if (status === 429) return reply.code(429).send({ error: "too_many_requests" });
    if (status < 500) return reply.code(status).send({ error: "invalid_request" });
    request.log.error({ errorName: error.name, frames: frames(error) }, "erreur interne");
    return reply.code(500).send({ error: "internal" });
  });
  // Le gestionnaire par défaut journalise l'adresse entière.
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "not_found" }));

  await app.register(cookie);
  // Limite posée route par route (config.rateLimit).
  await app.register(rateLimit, { global: false });
  app.addHook("onRequest", sameOriginGuard(deps.config.baseUrl.origin));

  app.get("/api/health", async (_request, reply) => {
    try {
      await deps.pool.query("SELECT 1");
      return { ok: true };
    } catch {
      return reply.code(503).send({ ok: false });
    }
  });

  authRoutes(app, deps);
  meRoutes(app, deps);
  weekRoutes(app, deps);

  return app;
}
