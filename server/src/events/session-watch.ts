/**
 * Vérifie qu'une session est toujours valable pour les flux ouverts. Les flux d'une même session (plusieurs onglets)
 * partagent une seule requête par période, et la vérification ne prolonge pas la session (lecture seule).
 */
import type pg from "pg";
import { hashToken } from "../security/secrets.ts";

export class SessionWatch {
  readonly #pool: pg.Pool;
  readonly #now: () => Date;
  readonly #ttlMs: number;
  readonly #checks = new Map<string, { at: number; alive: Promise<boolean> }>();

  constructor({ pool, now, ttlMs }: { pool: pg.Pool; now(): Date; ttlMs: number }) {
    this.#pool = pool;
    this.#now = now;
    this.#ttlMs = ttlMs;
  }

  /** Nombre de sessions suivies ; reste borné par les flux ouverts. */
  get size(): number { return this.#checks.size; }

  alive(token: string): Promise<boolean> {
    const at = this.#now().getTime();
    for (const [key, check] of this.#checks) if (at - check.at > 2 * this.#ttlMs) this.#checks.delete(key);
    const key = hashToken(token).toString("hex");
    const known = this.#checks.get(key);
    if (known && at - known.at <= this.#ttlMs) return known.alive;
    const alive = this.#pool.query(
      `SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > $2 AND a.disabled_at IS NULL`,
      [hashToken(token), this.#now()],
    ).then((result) => result.rows.length > 0);
    this.#checks.set(key, { at, alive });
    alive.catch(() => { if (this.#checks.get(key)?.alive === alive) this.#checks.delete(key); });
    return alive;
  }
}
