/** Nettoyage des tables qui ne servent plus : sessions expirées depuis longtemps, nonces OpenID périmés. */
import type pg from "pg";
import { purgeUsage } from "../stats/usage.ts";

const DAY = 86_400_000;
/** Une session expirée garde sa ligne un mois : les abonnements d'alertes qui y sont liés cessent d'être « vivants » dès l'expiration. */
const EXPIRED_SESSION_DAYS = 30;
/** Au-delà d'un jour, la date du nonce suffit à le refuser (routes/auth.ts). */
const NONCE_MAX_AGE_MS = DAY;
const EVERY_MS = 3_600_000;

export async function purgeStale(pool: pg.Pool, now: Date): Promise<{ sessions: number; nonces: number }> {
  // Les abonnements push liés à une session supprimée partent avec elle (ON DELETE CASCADE).
  const sessions = await pool.query("DELETE FROM sessions WHERE expires_at < $1",
    [new Date(now.getTime() - EXPIRED_SESSION_DAYS * DAY)]);
  const nonces = await pool.query("DELETE FROM openid_nonces WHERE seen_at < $1", [new Date(now.getTime() - NONCE_MAX_AGE_MS)]);
  await purgeUsage(pool, now);
  await pool.query("DELETE FROM steam_calls WHERE day < $1::date - 60", [now.toISOString().slice(0, 10)]);
  await pool.query("DELETE FROM admin_links WHERE expires_at < $1", [now]);
  await pool.query("DELETE FROM admin_devices WHERE expires_at < $1", [now]);
  return { sessions: sessions.rowCount ?? 0, nonces: nonces.rowCount ?? 0 };
}

/** Rend une fonction à appeler à chaque tour du planificateur : elle ne travaille qu'une fois par heure. */
export function createPurger({ pool, now, log }: { pool: pg.Pool; now(): Date; log(line: string): void }): () => Promise<void> {
  let last = 0;
  return async () => {
    const at = now();
    if (at.getTime() - last < EVERY_MS) return;
    last = at.getTime();
    const { sessions, nonces } = await purgeStale(pool, at);
    if (sessions > 0 || nonces > 0) log(`nettoyage : ${sessions} sessions expirées, ${nonces} nonces supprimés`);
  };
}
