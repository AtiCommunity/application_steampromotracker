import { readdirSync, readFileSync } from "node:fs";
import type pg from "pg";
import { transaction } from "./pool.ts";

const DIRECTORY = new URL("migrations/", import.meta.url);
const LOCK = 727_001;

/** Applique chaque fichier SQL une seule fois, même si deux processus démarrent ensemble. */
export async function migrate(pool: pg.Pool): Promise<void> {
  await transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK]);
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)");
    const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    for (const name of readdirSync(DIRECTORY).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await client.query(readFileSync(new URL(name, DIRECTORY), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    }
  });
}
