import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { managedCountry } from "../catalog/constants.ts";
import { createAccount, findAccount, setDetectedCountry } from "../accounts/accounts.ts";
import type { Deps } from "../app.ts";
import { loginUrl, verifyCallback } from "../auth/openid.ts";
import { transaction } from "../db/pool.ts";
import { setSessionCookie } from "../security/guard.ts";
import { hashToken, randomToken } from "../security/secrets.ts";
import { COOKIE_OPTIONS, createSession, destroySession, SESSION_COOKIE } from "../security/sessions.ts";
import { fetchPlayerInfo } from "../steam/profile.ts";

const STATE_COOKIE = "__Host-state";
const SHORT_SECONDS = 600;
const shortCookie = { ...COOKIE_OPTIONS, maxAge: SHORT_SECONDS };
const limited = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

export function authRoutes(app: FastifyInstance, deps: Deps): void {
  const { config, pool } = deps;

  /**
   * Ouvre la session de ce navigateur et ferme la précédente. S'il s'agit du même
   * compte, les alertes du navigateur passent à la nouvelle : sans cela, la
   * déconnexion suivante ne les couperait pas.
   */
  async function openSession(request: FastifyRequest, reply: FastifyReply, accountId: number) {
    const token = await createSession(pool, accountId, deps.now());
    const previous = request.cookies[SESSION_COOKIE];
    if (previous) {
      await transaction(pool, async (client) => {
        await client.query(
          "UPDATE push_subscriptions SET session_hash = $1 WHERE session_hash = $2 AND account_id = $3",
          [hashToken(token), hashToken(previous), accountId]);
        await client.query(
          `UPDATE sessions SET device_name = old.device_name FROM sessions old
           WHERE sessions.token_hash = $1 AND old.token_hash = $2 AND old.account_id = $3`,
          [hashToken(token), hashToken(previous), accountId]);
        await client.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(previous)]);
      });
    }
    setSessionCookie(reply, token);
  }

  async function useNonce(nonce: string): Promise<boolean> {
    // Au-delà d'un jour, la date du nonce suffit à le refuser.
    await pool.query("DELETE FROM openid_nonces WHERE seen_at < $1", [new Date(deps.now().getTime() - 86_400_000)]);
    const result = await pool.query(
      "INSERT INTO openid_nonces (nonce, seen_at) VALUES ($1, $2) ON CONFLICT DO NOTHING", [nonce, deps.now()]);
    return result.rowCount === 1;
  }

  app.get("/api/auth/steam/start", limited, async (_request, reply) => {
    const state = randomToken();
    reply.setCookie(STATE_COOKIE, state, shortCookie);
    return reply.redirect(loginUrl(config.baseUrl, state));
  });

  app.get("/api/auth/steam/callback", limited, async (request, reply) => {
    reply.clearCookie(STATE_COOKIE, COOKIE_OPTIONS);
    const result = await verifyCallback({
      query: request.query as Record<string, unknown>,
      baseUrl: config.baseUrl,
      state: request.cookies[STATE_COOKIE],
      fetch: deps.fetch,
      useNonce,
      now: deps.now(),
    });
    if (!result.ok) return reply.redirect("/?erreur=connexion");

    // Le nom est facultatif : même une clé du serveur refusée n'arrête pas la connexion.
    const readInfo = () => fetchPlayerInfo(deps.http, config.steamServerKey, result.steamid)
      .catch((error: unknown) => {
        request.log.error({ errorName: (error as Error)?.name }, "nom du compte illisible");
        return { personaName: null, countryCode: null };
      });
    // Pays déduit : celui du profil Steam s'il est public et géré, sinon celui de l'IP (modifiable ensuite).
    const detect = (info: { countryCode: string | null }) => managedCountry(info.countryCode) ?? managedCountry(deps.geo?.country(request.ip));

    const account = await findAccount(pool, result.steamid);
    if (account?.disabled) return reply.redirect("/?erreur=compte");
    if (account) {
      // Compte d'avant le bandeau de pays : on enregistre le pays déduit à cette connexion.
      if (!account.detected) {
        const country = detect(await readInfo());
        if (country) await setDetectedCountry(pool, account.id, country);
      }
      await openSession(request, reply, account.id);
      return reply.redirect("/");
    }

    // Inconnu : la connexion Steam réussie crée le compte.
    const info = await readInfo();
    const country = detect(info);
    const id = await createAccount(pool, { steamid: result.steamid, personaName: info.personaName, country }, deps.now());
    await openSession(request, reply, id);
    deps.collectSoon(id);
    return reply.redirect("/");
  });

  app.post("/api/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await destroySession(pool, token);
    reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    return { ok: true };
  });
}
