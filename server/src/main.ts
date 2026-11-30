/** Démarrage du serveur : configuration, base, planificateur, puis écoute. */
import { buildApp } from "./app.ts";
import { CatalogCache } from "./collect/catalog-cache.ts";
import { collectForAccount } from "./collect/collect.ts";
import { Scheduler } from "./collect/scheduler.ts";
import { ConfigError, loadConfig, type Config } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { describeError } from "./describe-error.ts";
import { createPool } from "./db/pool.ts";
import { webPushSender } from "./push/send.ts";
import { verifyEncryptionKey } from "./security/key-check.ts";
import { SteamHttp } from "./steam/http.ts";

async function main(config: Config): Promise<void> {
  const now = () => new Date();
  const log = (line: string) => console.log(`${now().toISOString()} ${line}`);
  const http = new SteamHttp();
  const pool = createPool(config.databaseUrl);
  await migrate(pool);
  await verifyEncryptionKey(pool, config.encryptionKey);

  const collectDeps = {
    pool, http, now, serverKey: config.steamServerKey, encryptionKey: config.encryptionKey,
    catalog: new CatalogCache(http, config.steamServerKey, now),
  };
  const scheduler = new Scheduler({
    pool, now, log,
    collect: async (id) => {
      const started = Date.now();
      const result = await collectForAccount(collectDeps, id);
      const outcome = result.status === "failed" ? `échec : ${result.reason}` : result.status;
      log(`collecte du compte ${id} : ${outcome} en ${((Date.now() - started) / 1000).toFixed(1)} s`);
    },
  });
  const app = await buildApp({
    config, pool, http, now,
    fetch: (url, init) => fetch(url, init),
    push: webPushSender(config.vapid),
    collectSoon: (id) => scheduler.collectSoon(id),
  });
  await app.listen({ host: "0.0.0.0", port: config.port });
  scheduler.start();

  const shutdown = async () => {
    await app.close();
    await scheduler.stop();
    await pool.end();
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());
}

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`Configuration : ${error.message}`);
  process.exit(2);
}
try {
  await main(config);
} catch (error) {
  console.error(`Démarrage impossible : ${describeError(error)}`);
  process.exit(error instanceof ConfigError ? 2 : 1);
}
