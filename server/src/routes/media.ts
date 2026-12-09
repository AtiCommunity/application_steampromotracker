import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import type { GameMedia } from "../api.ts";
import { requireAccount } from "../security/guard.ts";
import { adultClause } from "../selection/adult.ts";
import { demoMedia } from "../demo/media.ts";
import { fetchGameMedia } from "../steam/media.ts";

const MAX_ID = 2_147_483_647;
const KEEP_MS = 7 * 24 * 3600_000;
/** Après un échec de Steam, le jeu n'est pas relu avant ce délai : une panne ne déclenche pas un appel par visite. */
const RETRY_MS = 60_000;
const MAX_FAILURES = 5_000;
const RATE = { rateLimit: { max: 60, timeWindow: "1 minute" } };

/**
 * Les captures et les trailers d'un jeu, lus chez Steam à la première demande puis gardés 7 jours.
 * Seuls les jeux déjà relevés sont servis, et un jeu adulte reste introuvable pour qui filtre ce contenu.
 */
export function mediaRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const inflight = new Map<number, Promise<GameMedia | null>>();
  /** Jeu → instant avant lequel Steam n'est plus appelé pour lui. Borné : les entrées échues sont retirées, les plus anciennes écartées. */
  const failedUntil = new Map<number, number>();

  function remember(appid: number): void {
    const now = deps.now().getTime();
    for (const [id, until] of failedUntil) if (until <= now) failedUntil.delete(id);
    while (failedUntil.size >= MAX_FAILURES) failedUntil.delete(failedUntil.keys().next().value!);
    failedUntil.set(appid, now + RETRY_MS);
  }

  async function read(appid: number, hidden: (info: string) => string, join: string, args: unknown[]) {
    const { rows: [game] } = await pool.query(
      `SELECT NOT (${hidden("i")}) AS shown, m.media, m.fetched_at AS "fetchedAt"
       FROM game_infos i ${join} LEFT JOIN game_media m ON m.appid = i.appid WHERE i.appid = $1`, [appid, ...args]);
    return game as { shown: boolean; media: GameMedia | null; fetchedAt: Date | null } | undefined;
  }

  /** Une seule lecture de Steam à la fois par jeu. */
  function refresh(appid: number): Promise<GameMedia | null> {
    const running = inflight.get(appid);
    if (running) return running;
    const job = (async () => {
      // Serveur de test : jamais d'appel à Steam, des médias fictifs.
      const media = deps.config.demo ? demoMedia(appid) : (await fetchGameMedia(deps.http, deps.config.steamServerKey, appid)) ?? { trailers: [], screenshots: [] };
      if (media.trailers.length + media.screenshots.length === 0) app.log.info({ appid }, "médias : rien d'exploitable dans la réponse de Steam");
      await pool.query(
        `INSERT INTO game_media (appid, media, fetched_at) VALUES ($1, $2, $3)
         ON CONFLICT (appid) DO UPDATE SET media = $2, fetched_at = $3`, [appid, JSON.stringify(media), deps.now()]);
      return media;
    })().finally(() => inflight.delete(appid));
    inflight.set(appid, job);
    return job;
  }

  async function serve(appid: number, game: Awaited<ReturnType<typeof read>>, reply: import("fastify").FastifyReply) {
    if (!game?.shown) return reply.code(404).send({ error: "not_found" });
    if (game.media && game.fetchedAt && deps.now().getTime() - game.fetchedAt.getTime() < KEEP_MS) return game.media;
    // Steam vient d'échouer pour ce jeu : on ne le rappelle pas avant ~60 s.
    const retryAt = failedUntil.get(appid);
    if (retryAt !== undefined && retryAt > deps.now().getTime()) return game.media ?? reply.code(502).send({ error: "unavailable" });
    try {
      return await refresh(appid);
    } catch {
      remember(appid);
      // Steam injoignable : la copie périmée vaut mieux que rien ; la fiche se lit sans galerie sinon.
      return game.media ?? reply.code(502).send({ error: "unavailable" });
    }
  }
  const parse = (value: string) => (/^\d{1,10}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_ID ? Number(value) : 0);

  app.get<{ Params: { appid: string } }>("/api/games/:appid/media", { preHandler: requireAccount(deps), config: RATE }, async (request, reply) => {
    const appid = parse(request.params.appid);
    if (!appid) return reply.code(400).send({ error: "invalid_request" });
    const game = await read(appid, (i) => adultClause(i, "a"), "JOIN accounts a ON a.id = $2", [request.account!.id]);
    return serve(appid, game, reply);
  });

  app.get<{ Params: { appid: string } }>("/api/public/games/:appid/media", { config: RATE }, async (request, reply) => {
    const appid = parse(request.params.appid);
    if (!appid) return reply.code(400).send({ error: "invalid_request" });
    const game = await read(appid, (i) => adultClause(i, "a"), "CROSS JOIN (SELECT true AS hide_adult) a", []);
    return serve(appid, game, reply);
  });
}
