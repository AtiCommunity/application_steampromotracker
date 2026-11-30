import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { findAccount, registerWithInvite } from "../accounts/accounts.ts";
import type { Deps } from "../app.ts";
import { loginUrl, verifyCallback } from "../auth/openid.ts";
import { transaction } from "../db/pool.ts";
import { setSessionCookie } from "../security/guard.ts";
import { hashToken, randomToken } from "../security/secrets.ts";
import { COOKIE_OPTIONS, createSession, destroySession, SESSION_COOKIE } from "../security/sessions.ts";
import { fetchPersonaName } from "../steam/profile.ts";

const STATE_COOKIE = "__Host-state";
const SIGNUP_COOKIE = "__Host-signup";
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

    const account = await findAccount(pool, result.steamid);
    if (account?.disabled) return reply.redirect("/?erreur=compte");
    if (account) {
      await openSession(request, reply, account.id);
      return reply.redirect("/");
    }

    // Inconnu : on retient seulement, 10 minutes, que Steam l'a authentifié.
    // Le nom est facultatif : même une clé du serveur refusée n'arrête pas l'inscription.
    const name = await fetchPersonaName(deps.http, config.steamServerKey, result.steamid)
      .catch((error: unknown) => {
        request.log.error({ errorName: (error as Error)?.name }, "nom du compte illisible");
        return null;
      });
    const token = randomToken();
    await pool.query("DELETE FROM signups WHERE expires_at <= $1", [deps.now()]);
    await pool.query("INSERT INTO signups (token_hash, steamid, persona_name, expires_at) VALUES ($1, $2, $3, $4)",
      [hashToken(token), result.steamid, name, new Date(deps.now().getTime() + SHORT_SECONDS * 1000)]);
    reply.setCookie(SIGNUP_COOKIE, token, shortCookie);
    return reply.redirect("/?inscription=1");
  });

  const signupBody = {
    type: "object",
    required: ["code"],
    additionalProperties: false,
    properties: { code: { type: "string", maxLength: 64 } },
  } as const;

  app.post<{ Body: { code: string } }>(
    "/api/signup", { ...limited, schema: { body: signupBody } },
    async (request, reply) => {
      const token = request.cookies[SIGNUP_COOKIE];
      const { rows } = token
        ? await pool.query("SELECT steamid, persona_name FROM signups WHERE token_hash = $1 AND expires_at > $2",
          [hashToken(token), deps.now()])
        : { rows: [] };
      if (!token || !rows[0]) return reply.code(400).send({ error: "signup_expired" });

      const registration = await registerWithInvite(
        pool, { steamid: rows[0].steamid, personaName: rows[0].persona_name, code: request.body.code }, deps.now());
      if (!registration.ok) return reply.code(400).send({ error: "invalid_code" });

      await pool.query("DELETE FROM signups WHERE token_hash = $1", [hashToken(token)]);
      reply.clearCookie(SIGNUP_COOKIE, COOKIE_OPTIONS);
      await openSession(request, reply, registration.accountId);
      deps.collectSoon(registration.accountId);
      return { ok: true };
    });

  app.post("/api/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await destroySession(pool, token);
    reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    reply.clearCookie(SIGNUP_COOKIE, COOKIE_OPTIONS);
    return { ok: true };
  });
}
