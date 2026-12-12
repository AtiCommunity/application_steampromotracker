/** Accès administrateur : lien à usage unique, puis cookie propre à l'appareil (aucun lien avec les comptes Steam). */
import type { FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import type { Deps } from "../app.ts";
import { hashToken, randomToken } from "../security/secrets.ts";

export const ADMIN_COOKIE = "__Host-admin";
const DAY = 86_400_000;
export const LINK_DAYS = 10;
export const DEVICE_DAYS = 90;
export const ADMIN_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

export async function createAdminLink(pool: pg.Pool, now: Date): Promise<string> {
  const token = randomToken();
  await pool.query("INSERT INTO admin_links (token_hash, created_at, expires_at) VALUES ($1, $2, $3)",
    [hashToken(token), now, new Date(now.getTime() + LINK_DAYS * DAY)]);
  return token;
}

/** Consomme le lien (une seule fois) et autorise un appareil ; null si le lien est inconnu, utilisé ou périmé. */
export async function redeemAdminLink(pool: pg.Pool, token: string, label: string | null, now: Date, current?: string): Promise<string | null> {
  const used = await pool.query(
    "UPDATE admin_links SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2",
    [hashToken(token), now]);
  if (used.rowCount !== 1) return null;
  // Le navigateur est déjà autorisé : même appareil, validité renouvelée (pas de seconde ligne).
  if (current) {
    const renewed = await pool.query(
      "UPDATE admin_devices SET expires_at = $2, last_seen_at = $3 WHERE token_hash = $1 AND expires_at > $3",
      [hashToken(current), new Date(now.getTime() + DEVICE_DAYS * DAY), now]);
    if (renewed.rowCount === 1) return current;
  }
  const device = randomToken();
  await pool.query("INSERT INTO admin_devices (token_hash, created_at, expires_at, last_seen_at, label) VALUES ($1, $2, $3, $2, $4)",
    [hashToken(device), now, new Date(now.getTime() + DEVICE_DAYS * DAY), label]);
  return device;
}

declare module "fastify" {
  interface FastifyRequest { adminDeviceHash?: Buffer }
}

/** Préhandler : tout visiteur autre que l'administrateur reçoit un 404 identique à une page inconnue. */
export function requireAdmin(deps: Pick<Deps, "pool" | "now" | "config">) {
  const hostOnly = deps.config.adminOrigin ? new URL(deps.config.adminOrigin).host : null;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const notFound = () => reply.code(404).send({ error: "not_found" });
    if (hostOnly && request.headers.host !== hostOnly) return notFound();
    const token = request.cookies[ADMIN_COOKIE];
    if (!token) return notFound();
    const hash = hashToken(token);
    const now = deps.now();
    const { rowCount } = await deps.pool.query(
      "UPDATE admin_devices SET last_seen_at = $2 WHERE token_hash = $1 AND expires_at > $2", [hash, now]);
    if (rowCount !== 1) return notFound();
    request.adminDeviceHash = hash;
  };
}
