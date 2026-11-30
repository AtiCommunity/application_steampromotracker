import type pg from "pg";
import { transaction } from "../db/pool.ts";
import { hashCode } from "./invites.ts";

export type Registration = { ok: true; accountId: number } | { ok: false; reason: "invalid_code" };

class Refused extends Error {}

/** Compte créé et code consommé ensemble, ou rien. */
export async function registerWithInvite(
  pool: pg.Pool,
  { steamid, personaName, code }: { steamid: string; personaName: string | null; code: string },
  now: Date,
): Promise<Registration> {
  try {
    const accountId = await transaction(pool, async (client) => {
      const created = await client.query(
        `INSERT INTO accounts (steamid, persona_name, created_at) VALUES ($1, $2, $3)
         ON CONFLICT (steamid) DO NOTHING RETURNING id`, [steamid, personaName, now]);
      if (created.rowCount !== 1) throw new Refused();
      const id: number = created.rows[0].id;
      // La ligne du code est verrouillée : une seconde inscription attend puis ne trouve rien.
      const used = await client.query(
        `UPDATE invites SET used_at = $2, used_by = $3
         WHERE code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2`,
        [hashCode(code), now, id]);
      if (used.rowCount !== 1) throw new Refused();
      return id;
    });
    return { ok: true, accountId };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: "invalid_code" };
    throw error;
  }
}

export async function findAccount(pool: pg.Pool, steamid: string): Promise<{ id: number; disabled: boolean } | null> {
  const { rows } = await pool.query("SELECT id, disabled_at FROM accounts WHERE steamid = $1", [steamid]);
  return rows[0] ? { id: rows[0].id, disabled: rows[0].disabled_at !== null } : null;
}

export async function listAccounts(pool: pg.Pool) {
  return (await pool.query("SELECT id, steamid, persona_name, created_at, disabled_at FROM accounts ORDER BY id")).rows;
}

/** Ferme les sessions (et donc les alertes) ; l'historique reste. */
export async function disableAccount(pool: pg.Pool, id: number, now: Date): Promise<boolean> {
  return transaction(pool, async (client) => {
    const result = await client.query(
      "UPDATE accounts SET disabled_at = $2 WHERE id = $1 AND disabled_at IS NULL", [id, now]);
    await client.query("DELETE FROM sessions WHERE account_id = $1", [id]);
    return result.rowCount === 1;
  });
}

export async function enableAccount(pool: pg.Pool, id: number): Promise<boolean> {
  const result = await pool.query(
    "UPDATE accounts SET disabled_at = NULL WHERE id = $1 AND disabled_at IS NOT NULL", [id]);
  return result.rowCount === 1;
}

export async function deleteAccount(pool: pg.Pool, id: number): Promise<void> {
  await transaction(pool, async (client) => {
    await client.query("DELETE FROM signups WHERE steamid = (SELECT steamid FROM accounts WHERE id = $1)", [id]);
    await client.query("DELETE FROM accounts WHERE id = $1", [id]);
  });
}
