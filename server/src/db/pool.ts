import pg from "pg";

// Identifiants « bigint » lus en nombres ; colonnes « date » gardées en texte AAAA-MM-JJ.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export function createPool(url: string, schema?: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  // Sans écouteur, une connexion coupée au repos arrêterait le processus.
  pool.on("error", (error) => console.error(`connexion à la base perdue : ${error.name}`));
  return pool;
}

/** Exécute `work` dans une transaction, annulée à la moindre erreur. */
export async function transaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
