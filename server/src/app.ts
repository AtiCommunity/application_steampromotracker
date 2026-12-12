import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type pg from "pg";
import type { Config } from "./config.ts";
import { CONTENT_POLICY } from "./content-policy.ts";
import type { EventHub } from "./events/hub.ts";
import type { PushSender } from "./push/send.ts";
import { demoRoutes } from "./demo/routes.ts";
import { eventRoutes } from "./routes/events.ts";
import { authRoutes } from "./routes/auth.ts";
import { mediaRoutes } from "./routes/media.ts";
import { interestsRoutes } from "./routes/interests.ts";
import { marksRoutes } from "./routes/marks.ts";
import { historyRoutes } from "./routes/history.ts";
import { meRoutes } from "./routes/me.ts";
import { publicRoutes } from "./routes/public.ts";
import { pushRoutes } from "./routes/push.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { weekRoutes } from "./routes/weeks.ts";
import { adminRoutes } from "./routes/admin.ts";
import { usageHook } from "./stats/usage.ts";
import { findSharedGame, injectPreview, parseShare, previewTags, previewTitle } from "./share-preview.ts";
import type { GeoLookup } from "./geo/lookup.ts";
import { sameOriginGuard } from "./security/guard.ts";
import type { FetchLike, JsonGetter } from "./steam/http.ts";

export interface Deps {
  config: Config;
  pool: pg.Pool;
  http: JsonGetter;
  fetch: FetchLike;
  push: PushSender;
  /** Diffuse les signaux aux pages ouvertes (flux `/api/events`). */
  events: EventHub;
  /** Intervalle du battement du flux d'événements (essais seulement). */
  livePingMs?: number;
  /** Pays d'une adresse IP (base locale) ; absent : aucun pays déduit. */
  geo?: GeoLookup;
  collectSoon(accountId: number): void;
  /** Un geste du compte qui change « Pour vous » (♥, masquage, envies) : recalcul différé, sans Steam. */
  rescoreSoon(accountId: number): void;
  now(): Date;
  webRoot?: string;
  /** Essais : la réponse attend l'écriture des compteurs, pour qu'aucune écriture ne reste en vol entre deux essais. */
  usageSync?: boolean;
  logStream?: { write(line: string): void };
}

// La chaîne de requête peut porter des secrets (retour de Steam) : seul le chemin est journalisé.
const pathOf = (url: string) => url.split("?")[0]!;

// La première ligne d'une pile reprend le message, qui peut contenir une donnée secrète.
const frames = (error: Error) => (error.stack ?? "").split("\n").filter((l) => l.startsWith("    at ")).join("\n");

// L'application construite, à côté du serveur (dans l'image comme dans le dépôt).
const WEB_ROOT = fileURLToPath(new URL("../../web/dist/", import.meta.url));
// Les adresses de l'application, une à une : toute autre adresse reste introuvable.
const WEB_PAGES = ["/historique", "/parametres", "/semaines/:week", "/admin"];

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

  // Réponses compressées (le client choisit par Accept-Encoding) : page, scripts, styles et JSON de l'API.
  // Le flux /api/events échappe à ce crochet (reply.hijack) et n'est jamais retardé. Aucun corps de requête compressé.
  await app.register(compress, { global: true, globalDecompression: false, encodings: ["zstd", "br", "gzip"], threshold: 1024 });
  await app.register(cookie);
  // Limite posée route par route (config.rateLimit).
  await app.register(rateLimit, { global: false });
  app.addHook("onRequest", sameOriginGuard(deps.config.baseUrl.origin, deps.config.adminOrigin));
  app.addHook("onSend", async (request, reply) => {
    reply.header("content-security-policy", CONTENT_POLICY);
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    // Les réponses de l'API sont propres à un compte : aucune copie ne doit être gardée.
    // L'aperçu du visiteur ne dépend d'aucun compte : il peut être gardé quelques minutes.
    // Sauf le pays déduit de l'IP : il dépend de chaque visiteur, aucune copie partagée ne doit le servir.
    if (request.url.startsWith("/api/public/") && !request.url.startsWith("/api/public/geo") && reply.statusCode === 200) reply.header("cache-control", "public, max-age=300");
    else if (request.url.startsWith("/api/")) reply.header("cache-control", "no-store");
    // Les fichiers sous /assets/ portent une empreinte dans leur nom : leur contenu ne change jamais.
    else if (request.url.startsWith("/assets/") && reply.statusCode < 400) {
      reply.header("cache-control", "public, max-age=31536000, immutable");
    } else reply.header("cache-control", "no-cache");
  });
  const webRoot = deps.webRoot ?? WEB_ROOT;
  await app.register(staticFiles, { root: webRoot, cacheControl: false, index: false });
  // Un lien de jeu reçoit des balises d'aperçu pour les robots (Discord…) : catalogue seul, aucun compte lu.
  const page = async (request: FastifyRequest<{ Params: { week?: string } }>, reply: FastifyReply) => {
    // Sur le sous-domaine des statistiques, la page est servie à la racine : la page se reconnaît à cette balise.
    const onAdminHost = !!deps.config.adminOrigin && request.headers.host === new URL(deps.config.adminOrigin).host;
    // Avec ADMIN_HOST, /admin n'existe nulle part : la page est uniquement à la racine de ce sous-domaine, qui ne sert rien d'autre.
    if (deps.config.adminOrigin && (request.routeOptions.url === "/admin" || (onAdminHost && request.routeOptions.url !== "/"))) {
      return reply.code(404).send({ error: "not_found" });
    }
    if (onAdminHost) {
      const html = await readFile(join(webRoot, "index.html"), "utf8");
      return reply.type("text/html; charset=utf-8").send(html.replace("</head>", `  <meta name="spt-admin" content="${deps.config.baseUrl.origin}">\n</head>`));
    }
    const share = parseShare(request.query as Record<string, unknown>);
    const week = request.params.week && /^\d{4}-\d\d-\d\d$/.test(request.params.week) ? request.params.week : null;
    const game = share ? await findSharedGame(deps.pool, share, week, deps.now()).catch(() => null) : null;
    if (!share || !game) return reply.sendFile("index.html");
    const html = await readFile(join(webRoot, "index.html"), "utf8");
    const tags = previewTags(game, share.locale, deps.config.baseUrl, request.url, share.country);
    return reply.type("text/html; charset=utf-8").send(injectPreview(html, tags, previewTitle(game, share.locale)));
  };
  for (const path of ["/", ...WEB_PAGES]) app.get(path, page);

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
  publicRoutes(app, deps);
  marksRoutes(app, deps);
  interestsRoutes(app, deps);
  historyRoutes(app, deps);
  mediaRoutes(app, deps);
  pushRoutes(app, deps);
  sessionRoutes(app, deps);
  eventRoutes(app, deps);
  adminRoutes(app, deps);
  usageHook(app, deps);
  if (deps.config.demo) demoRoutes(app);

  return app;
}
