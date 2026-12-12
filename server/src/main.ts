/** Démarrage du serveur : configuration, base, planificateur, puis écoute. */
import { buildApp } from "./app.ts";
import { CatalogCollector, type CatalogSource } from "./collect/catalog-collector.ts";
import { Rescorer } from "./collect/rescorer.ts";
import { classifyAccount, rescoreAccount } from "./collect/classify.ts";
import { EventHub } from "./events/hub.ts";
import { Scheduler } from "./collect/scheduler.ts";
import { lastRun } from "./catalog/store.ts";
import { collectedCountries } from "./catalog/constants.ts";
import { ConfigError, loadConfig, type Config } from "./config.ts";
import { DemoAccountSource } from "./demo/account.ts";
import { DemoCatalog } from "./demo/catalog.ts";
import { checkDemoMarker } from "./demo/guard.ts";
import { seedDemoStats } from "./demo/stats.ts";
import { NoSteam } from "./demo/no-steam.ts";
import { migrate } from "./db/migrate.ts";
import { describeError } from "./describe-error.ts";
import { createPurger } from "./db/purge.ts";
import { createPool } from "./db/pool.ts";
import { openGeo } from "./geo/lookup.ts";
import { sendDigests } from "./push/digest.ts";
import { webPushSender } from "./push/send.ts";
import { verifyEncryptionKey } from "./security/key-check.ts";
import { parseDailyLimit, SteamBudget } from "./steam/budget.ts";
import { SteamHttp } from "./steam/http.ts";

async function main(config: Config): Promise<void> {
  const now = () => new Date();
  const log = (line: string) => console.log(`${now().toISOString()} ${line}`);
  // Mode démo (instance de test seulement) : jamais d'appel à Steam, catalogue et compte fictifs.
  const steam = config.demo ? new NoSteam() : new SteamHttp();
  const pool = createPool(config.databaseUrl);
  await migrate(pool);
  // Tous les appels à Steam passent par un budget quotidien commun, bien sous la limite de Steam (STEAM_DAILY_CALLS).
  const budget = new SteamBudget({ pool, now, log, dailyLimit: parseDailyLimit(process.env["STEAM_DAILY_CALLS"]) });
  const http = config.demo ? steam : budget.wrap(steam, "fiches");
  const catalogHttp = config.demo ? steam : budget.wrap(steam, "catalogue");
  const accountHttp = config.demo ? steam : budget.wrap(steam, "comptes");
  // Noms de jeux par langue : priorité basse, arrêt à la moitié du plafond du jour.
  const namesHttp = config.demo ? undefined : budget.wrap(steam, "noms", "low");
  await checkDemoMarker(pool, config.demo);
  await verifyEncryptionKey(pool, config.encryptionKey);

  const demoCatalog = config.demo ? new DemoCatalog({ pool, now, baseUrl: config.baseUrl }) : null;
  const collector: CatalogSource = demoCatalog ?? new CatalogCollector({ pool, http: catalogHttp, ...(namesHttp ? { namesHttp } : {}), serverKey: config.steamServerKey, now });
  const classifyDeps = {
    pool, http: accountHttp, now, log, serverKey: config.steamServerKey, encryptionKey: config.encryptionKey,
    catalog: collector,
    ...(config.demo ? { accounts: new DemoAccountSource() } : {}),
  };
  if (demoCatalog) {
    await demoCatalog.prepareAll();
    await seedDemoStats(pool, now());
    log("mode démo : données fictives, aucun appel à Steam");
  }
  const toCollect = collectedCountries(process.env["COLLECT_COUNTRIES"]);
  const geo = await openGeo(process.env["GEOIP_DB"]?.trim() || null, log);
  const push = webPushSender(config.vapid);
  const events = new EventHub();
  const scheduler = new Scheduler({
    pool, now, log,
    housekeeping: createPurger({ pool, now, log }),
    onCollected: (id) => events.publish({ type: "collected" }, id),
    catalogs: async () => {
      if (demoCatalog) { await seedDemoStats(pool, now()); return demoCatalog.prepareAll(); }
      let changed = false;
      for (const country of toCollect) {
        const started = Date.now();
        const before = await lastRun(pool, country);
        try {
          const run = await collector.ensure(country);
          if (run.id !== before?.id) {
            log(`catalogue ${country} : ${((Date.now() - started) / 1000).toFixed(1)} s`);
            changed = true;
          }
        } catch (error) {
          log(`catalogue ${country} en échec (${error instanceof Error ? error.name : "erreur inconnue"})`);
        }
      }
      // Un seul signal par tour, quel que soit le nombre de pays relevés.
      if (changed) events.publish({ type: "collected" });
    },
    digests: async () => {
      const result = await sendDigests({ pool, push, now, log });
      if (result.sent > 0) log(`résumés envoyés : ${result.sent} message(s) pour ${result.accounts} compte(s)`);
    },
    collect: async (id) => {
      const started = Date.now();
      const result = await classifyAccount(classifyDeps, id);
      const outcome = result.status === "failed" ? `échec : ${result.reason}` : result.status;
      log(`classement du compte ${id} : ${outcome} en ${((Date.now() - started) / 1000).toFixed(1)} s`);
      return result;
    },
  });
  // Un ♥, un masquage ou un changement d'envies : « Pour vous » est recalculé 3 s après le dernier geste, sans Steam.
  const rescorer = new Rescorer({
    run: (id) => rescoreAccount(classifyDeps, id),
    delayMs: 3000, log,
    onDone: (id) => events.publish({ type: "account", scope: "foryou" }, id),
  });
  const app = await buildApp({
    config, pool, http, now, geo,
    fetch: (url, init) => fetch(url, init),
    push, events,
    collectSoon: (id) => scheduler.collectSoon(id),
    rescoreSoon: (id) => rescorer.request(id),
  });
  await app.listen({ host: "0.0.0.0", port: config.port });
  scheduler.start();

  const shutdown = async () => {
    events.closeAll();
    await app.close();
    await rescorer.stop();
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
