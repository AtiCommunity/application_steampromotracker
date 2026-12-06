/** Garde-fous du mode démo : des données fictives et de vraies données ne doivent jamais se mélanger. */
import type pg from "pg";
import { ConfigError } from "../config.ts";

const NAME = "demo-data";

/**
 * Démo : la base doit être vide de relevés réels (ou déjà marquée) ; elle reçoit le marqueur.
 * Sans démo : une base marquée est refusée, pour qu'aucune donnée fictive ne serve la production.
 */
export async function checkDemoMarker(pool: pg.Pool, demo: boolean): Promise<void> {
  const { rows: marked } = await pool.query("SELECT 1 FROM settings WHERE name = $1", [NAME]);
  if (!demo) {
    if (marked.length > 0) {
      throw new ConfigError("cette base contient des données fictives : lancez le serveur avec DEMO_DATA=1, ou recréez le volume de la base");
    }
    return;
  }
  if (marked.length > 0) return;
  const { rows } = await pool.query("SELECT 1 FROM catalog_runs LIMIT 1");
  if (rows.length > 0) {
    throw new ConfigError("DEMO_DATA=1 mais cette base contient de vrais relevés : recréez le volume de la base de test (voir docs/serveur.md, « Données fictives du test »)");
  }
  await pool.query("INSERT INTO settings (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING", [NAME, Buffer.from("1")]);
}
