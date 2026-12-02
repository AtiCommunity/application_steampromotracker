import { randomBytes } from "node:crypto";
import type pg from "pg";
import { migrate } from "../../src/db/migrate.ts";
import { createPool } from "../../src/db/pool.ts";

/** Un schéma neuf et migré par appel, supprimé à la fermeture. */
export async function testDb(): Promise<{ pool: pg.Pool; close(): Promise<void> }> {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url) {
    throw new Error("TEST_DATABASE_URL est absente : lancez « docker compose run --rm tests » ou définissez-la");
  }
  const schema = `t_${randomBytes(6).toString("hex")}`;
  const admin = createPool(url);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool(url, schema);
  await migrate(pool);
  return {
    pool,
    async close() {
      if (!pool.ended) await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}
