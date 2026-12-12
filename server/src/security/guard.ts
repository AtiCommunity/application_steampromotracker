import type { FastifyReply, FastifyRequest } from "fastify";
import type { Deps } from "../app.ts";
import { COOKIE_OPTIONS, readSession, SESSION_COOKIE, SESSION_SECONDS } from "./sessions.ts";

declare module "fastify" {
  interface FastifyRequest {
    account?: { id: number; tokenHash: Buffer };
  }
}

export function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_SECONDS });
}

/** Préhandler des routes réservées : pose `request.account` ou répond 401. */
export function requireAccount(deps: Pick<Deps, "pool" | "now">) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies[SESSION_COOKIE];
    const session = token ? await readSession(deps.pool, token, deps.now()) : null;
    if (!token || !session) return reply.code(401).send({ error: "not_signed_in" });
    request.account = { id: session.accountId, tokenHash: session.tokenHash };
    if (session.renewed) setSessionCookie(reply, token);
  };
}

/** Toute requête qui modifie doit venir des pages du site (en plus du cookie SameSite). */
export function sameOriginGuard(...origins: Array<string | null>) {
  const allowed = origins.filter((o): o is string => o !== null);
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.method !== "GET" && request.method !== "HEAD" && !allowed.includes(request.headers.origin ?? "")) {
      return reply.code(403).send({ error: "bad_origin" });
    }
  };
}
