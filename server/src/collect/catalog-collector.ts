/** Collecte du catalogue des promos : le serveur seul, avec sa clé, une fois par journée de collecte et par pays. */
import type pg from "pg";
import { COLLECT_MIN_DISCOUNT, collectOffsetMs, COUNTRIES, type Country } from "../catalog/constants.ts";
import { refreshGameNames } from "../catalog/game-names.ts";
import { refreshTagNames } from "../catalog/tags.ts";
import { expiredAppids, lastRun, openAppids, saveCatalogRun, type CatalogRun } from "../catalog/store.ts";
import { lastDue, parisDate, weekStart } from "../selection/week.ts";
import { fetchCatalog } from "../steam/deals.ts";
import { SteamFormatError } from "../steam/errors.ts";
import type { JsonGetter } from "../steam/http.ts";
import { fetchOfferStatuses } from "../steam/offers.ts";

export interface CatalogDeps {
  pool: pg.Pool;
  http: JsonGetter;
  /** Accès à Steam en priorité basse pour les noms de jeux par langue ; absent : ces noms ne sont pas lus. */
  namesHttp?: JsonGetter;
  serverKey: string;
  now(): Date;
}

/** Après une panne de Steam, on ne le rappelle pas avant ce délai. */
const RETRY_DELAY_MS = 3_600_000;

/** Ce dont le classement a besoin : le relevé du jour d'un pays. Le mode démo en fournit un sans Steam. */
export interface CatalogSource {
  ensure(country: Country): Promise<CatalogRun>;
}

export class CatalogCollector implements CatalogSource {
  readonly #deps: CatalogDeps;
  readonly #flights = new Map<Country, Promise<CatalogRun>>();
  readonly #failures = new Map<Country, { at: number; error: unknown }>();

  constructor(deps: CatalogDeps) {
    this.#deps = deps;
  }

  /** Le relevé de la journée de collecte pour ce pays ; il est fait maintenant s'il n'existe pas encore. */
  async ensure(country: Country): Promise<CatalogRun> {
    const flight = this.#flights.get(country);
    if (flight) return flight;
    const now = this.#deps.now();
    const last = await lastRun(this.#deps.pool, country);
    if (last && last.collectedAt >= lastDue(now, collectOffsetMs(country))) return last;
    // Aucune attente entre cette vérification et la prise de la place : un seul vol par pays.
    const running = this.#flights.get(country);
    if (running) return running;
    const failed = this.#failures.get(country);
    if (failed && now.getTime() - failed.at < RETRY_DELAY_MS) throw failed.error;
    const started = this.#collect(country).then(
      (run) => { this.#failures.delete(country); return run; },
      (error: unknown) => { this.#failures.set(country, { at: now.getTime(), error }); throw error; },
    ).finally(() => { this.#flights.delete(country); });
    this.#flights.set(country, started);
    return started;
  }

  async #collect(country: Country): Promise<CatalogRun> {
    const { pool, http, serverKey } = this.#deps;
    const language = COUNTRIES[country];
    const catalog = await fetchCatalog(http, serverKey, { country, language, minDiscount: COLLECT_MIN_DISCOUNT });
    if (catalog.length === 0) throw new SteamFormatError("aucune promo reçue");
    const now = this.#deps.now();
    // Les jeux de la semaine sortis du catalogue : Steam dit si leur promo est vraiment finie.
    const listed = new Set(catalog.map((e) => e.deal.appid));
    const week = weekStart(parisDate(now));
    const missing = (await openAppids(pool, country, week)).filter((appid) => !listed.has(appid));
    const expired = new Set(await expiredAppids(pool, country, week, now));
    const statuses = await fetchOfferStatuses(http, serverKey, missing, { country, language });
    // Terminée : Steam le confirme, ou la fin prévue est passée et Steam ne dit pas que la remise continue.
    const endedAppids = missing.filter((appid) => {
      const status = statuses.get(appid);
      return status === "ended" || (expired.has(appid) && status !== "discounted");
    });
    const run = await saveCatalogRun(pool, { country, now, entries: catalog, endedAppids });
    await refreshTagNames(pool, http, serverKey, now);
    // Les noms de jeux par langue sont un confort : une panne ou le budget épuisé n'arrête jamais la collecte.
    if (this.#deps.namesHttp) await refreshGameNames(pool, this.#deps.namesHttp, serverKey, now).catch(() => 0);
    return run;
  }
}
