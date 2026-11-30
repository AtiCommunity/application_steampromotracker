/**
 * Une clé de chiffrement bien formée mais fausse ne se voit qu'à l'usage : la base
 * garde un témoin chiffré par la première clé, relu à chaque démarrage.
 */
import type pg from "pg";
import { ConfigError } from "../config.ts";
import { transaction } from "../db/pool.ts";
import { decryptSecret, encryptSecret } from "./secrets.ts";

const NAME = "encryption-key-check";

export async function verifyEncryptionKey(pool: pg.Pool, key: Buffer): Promise<void> {
  await pool.query("INSERT INTO settings (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING",
    [NAME, encryptSecret(NAME, key, NAME)]);
  const { rows } = await pool.query("SELECT value FROM settings WHERE name = $1", [NAME]);
  try {
    decryptSecret(rows[0].value, key, NAME);
  } catch {
    throw new ConfigError(
      "ENCRYPTION_KEY ne correspond pas à cette base : remettez la valeur d'origine dans .env "
      + "(clé définitivement perdue : voir « key:reset » dans docs/serveur.md)");
  }
}

/** Clé perdue : les clés personnelles, illisibles, sont effacées et signalées à ressaisir. */
export async function resetEncryptionKey(pool: pg.Pool): Promise<number> {
  return transaction(pool, async (client) => {
    const result = await client.query(
      "UPDATE accounts SET personal_key = NULL, personal_key_invalid = true WHERE personal_key IS NOT NULL");
    await client.query("DELETE FROM settings WHERE name = $1", [NAME]);
    return result.rowCount ?? 0;
  });
}
