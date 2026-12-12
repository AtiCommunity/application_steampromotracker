import type pg from "pg";
import { transaction } from "../db/pool.ts";

/** Crée le compte d'un SteamID inconnu ; s'il existe déjà (deux connexions en même temps), renvoie le sien. */
export async function createAccount(
  pool: pg.Pool,
  { steamid, personaName, country = null }: { steamid: string; personaName: string | null; country?: string | null },
  now: Date,
): Promise<number> {
  // Pays par défaut du compte (modifiable ensuite dans la barre du haut) ; sans pays déduit, la valeur par défaut de la base.
  const { rows } = await pool.query(
    `INSERT INTO accounts (steamid, persona_name, created_at, country, detected_country) VALUES ($1, $2, $3, COALESCE($4, 'FR'), $4)
     ON CONFLICT (steamid) DO UPDATE SET steamid = EXCLUDED.steamid RETURNING id`, [steamid, personaName, now, country]);
  return rows[0].id;
}

export async function findAccount(pool: pg.Pool, steamid: string): Promise<{ id: number; disabled: boolean; detected: boolean } | null> {
  const { rows } = await pool.query("SELECT id, disabled_at, detected_country FROM accounts WHERE steamid = $1", [steamid]);
  return rows[0] ? { id: rows[0].id, disabled: rows[0].disabled_at !== null, detected: rows[0].detected_country !== null } : null;
}

/** Enregistre le pays déduit d'un compte qui n'en avait pas (comptes d'avant le bandeau de pays). */
export async function setDetectedCountry(pool: pg.Pool, id: number, country: string): Promise<void> {
  await pool.query("UPDATE accounts SET detected_country = $2 WHERE id = $1 AND detected_country IS NULL", [id, country]);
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
    await client.query("DELETE FROM accounts WHERE id = $1", [id]);
  });
}
