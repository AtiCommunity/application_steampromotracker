import type { Country } from "../api.ts";
import { lastDue } from "../selection/week.ts";
import { fetchCatalog } from "../steam/deals.ts";
import type { JsonGetter } from "../steam/http.ts";
import type { CatalogEntry } from "../steam/models.ts";

/** Pays vérifiés pendant l'essai, avec la langue des textes demandés à Steam. */
export const COUNTRIES = { FR: "french", US: "english" } as const satisfies Record<Country, string>;
export type { Country };

/**
 * La collecte part toujours de la remise la plus basse de l'application : la remise minimale
 * d'un compte est un filtre d'affichage, pas un critère de collecte.
 */
export const COLLECT_MIN_DISCOUNT = 50;

/** La liste des promos est la même pour tous : une lecture par pays et par journée de collecte. */
export class CatalogCache {
  readonly #entries = new Map<Country, { due: number; catalog: Promise<CatalogEntry[]> }>();
  readonly #http: JsonGetter;
  readonly #serverKey: string;
  readonly #now: () => Date;

  constructor(http: JsonGetter, serverKey: string, now: () => Date) {
    this.#http = http;
    this.#serverKey = serverKey;
    this.#now = now;
  }

  get(country: Country): Promise<CatalogEntry[]> {
    const due = lastDue(this.#now()).getTime();
    const cached = this.#entries.get(country);
    if (cached?.due === due) return cached.catalog;
    const catalog = fetchCatalog(this.#http, this.#serverKey,
      { country, language: COUNTRIES[country], minDiscount: COLLECT_MIN_DISCOUNT });
    this.#entries.set(country, { due, catalog });
    catalog.catch(() => {
      if (this.#entries.get(country)?.catalog === catalog) this.#entries.delete(country);
    });
    return catalog;
  }
}
