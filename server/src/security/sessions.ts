import type pg from "pg";
import { hashToken, randomToken } from "./secrets.ts";

export const SESSION_COOKIE = "__Host-session";
const DAY = 86_400_000;
const LIFETIME_DAYS = 90;
export const SESSION_SECONDS = LIFETIME_DAYS * 86_400;
export const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

const expiry = (now: Date) => new Date(now.getTime() + LIFETIME_DAYS * DAY);

export async function createSession(pool: pg.Pool | pg.PoolClient, accountId: number, now: Date): Promise<string> {
  const token = randomToken();
  await pool.query("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES ($1, $2, $3, $4)",
    [hashToken(token), accountId, now, expiry(now)]);
  return token;
}

/**
 * Une session expirée n'ouvre plus rien, mais sa ligne reste 30 jours (db/purge.ts) : les alertes de ce
 * navigateur y sont liées et ne cessent qu'à la déconnexion.
 */
export async function readSession(
  pool: pg.Pool,
  token: string,
  now: Date,
): Promise<{ accountId: number; tokenHash: Buffer; renewed: boolean } | null> {
  const tokenHash = hashToken(token);
  const { rows } = await pool.query(
    `SELECT s.account_id, s.expires_at FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > $2 AND a.disabled_at IS NULL`,
    [tokenHash, now],
  );
  const row = rows[0];
  if (!row) return null;
  // Au plus une prolongation par jour.
  const renewed = expiry(now).getTime() - row.expires_at.getTime() >= DAY;
  if (renewed) await pool.query("UPDATE sessions SET expires_at = $2 WHERE token_hash = $1", [tokenHash, expiry(now)]);
  return { accountId: row.account_id, tokenHash, renewed };
}

export async function destroySession(pool: pg.Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}
