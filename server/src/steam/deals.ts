import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { parseGameInfo } from "./details.ts";
import type { CatalogEntry, Deal } from "./models.ts";
import { DEALS_URL, dealsParams } from "./requests.ts";
import { asCount, asObject, type JsonObject } from "./values.ts";

export type { CatalogEntry, Deal } from "./models.ts";

function readOffer(offer: JsonObject): Omit<Deal, "appid" | "name"> | null {
  const finalCents = asCount(offer["final_price_in_cents"]);
  const originalCents = asCount(offer["original_price_in_cents"]);
  const discountPct = asCount(offer["discount_pct"]);
  const formattedPrice = offer["formatted_final_price"];
  if (finalCents === null || originalCents === null || typeof formattedPrice !== "string") return null;
  if (discountPct === null || discountPct < 1 || discountPct > 100) return null;
  const discounts = Array.isArray(offer["active_discounts"]) ? offer["active_discounts"] : [];
  const ends = discounts
    .map((d) => asCount(asObject(d)?.["discount_end_date"]))
    .filter((end): end is number => end !== null && end > 0);
  const endsAt = ends.length > 0 ? new Date(Math.min(...ends) * 1000) : null;
  return { finalCents, originalCents, discountPct, formattedPrice, endsAt };
}

// La « meilleure offre » de Steam peut être un lot de plusieurs jeux : on retient
// alors l'offre du jeu seul la moins chère.
export function gameOffer(item: JsonObject): Omit<Deal, "appid" | "name"> | null {
  const best = asObject(item["best_purchase_option"]);
  if (!best) return null;
  if (!("bundleid" in best)) return readOffer(best);
  const options = Array.isArray(item["purchase_options"]) ? item["purchase_options"] : [];
  const alone = options
    .map(asObject)
    .filter((o): o is JsonObject => o !== null && "packageid" in o && o["included_game_count"] === 1)
    .map(readOffer)
    .filter((o) => o !== null);
  return alone.sort((a, b) => a.finalCents - b.finalCents)[0] ?? null;
}

export function parseDeal(item: unknown): Deal | null {
  const source = asObject(item);
  if (!source) return null;
  const appid = asCount(source["appid"]);
  const name = source["name"];
  if (appid === null || typeof name !== "string" || name === "") return null;
  const offer = gameOffer(source);
  return offer ? { appid, name, ...offer } : null;
}

export interface CatalogOptions {
  country?: string;
  language?: string;
  minDiscount?: number;
  pageSize?: number;
  /** Garde-fou : au-delà, la lecture échoue plutôt que de rendre une liste coupée. */
  maxItems?: number;
  /** Appelé pour chaque article reçu et écarté ; sert au rapport d'essai. */
  onDiscard?: (reason: "unreadable" | "belowThreshold") => void;
}

// Des promos peuvent finir pendant la lecture : un léger écart au total est normal.
const TOTAL_TOLERANCE = 0.98;

/** Toutes les promos, avec les détails que la même réponse porte déjà. */
export async function fetchCatalog(http: JsonGetter, key: string, options: CatalogOptions = {}): Promise<CatalogEntry[]> {
  const { country = "FR", language = "french", minDiscount = 50, pageSize = 500, maxItems = 100_000 } = options;
  if (!Number.isInteger(minDiscount) || minDiscount < 50 || minDiscount > 100) {
    throw new RangeError("le seuil de remise doit être un entier de 50 à 100");
  }
  const catalog = new Map<number, CatalogEntry>();
  let start = 0;
  let total = 0;
  let readable = 0;
  do {
    const params = dealsParams(key, { country, language, minDiscount, start, count: pageSize });
    const response = asObject((await http.getJson(DEALS_URL, params))["response"]);
    const announced = asCount(asObject(response?.["metadata"])?.["total_matching_records"]);
    if (!response || announced === null) throw new SteamFormatError("réponse de promos au format inconnu");
    total = announced;
    if (total > maxItems) throw new SteamFormatError("Steam annonce plus de promos que le plafond de sécurité");
    const items = response["store_items"];
    if (items !== undefined && !Array.isArray(items)) {
      throw new SteamFormatError("liste de promos au format inconnu");
    }
    if (items === undefined && start === 0 && total > 0) {
      throw new SteamFormatError("des promos sont annoncées mais la liste est absente");
    }
    if (!items || items.length === 0) break;
    for (const item of items) {
      const deal = parseDeal(item);
      const info = deal && parseGameInfo(item);
      if (!deal || !info) {
        options.onDiscard?.("unreadable");
        continue;
      }
      readable++;
      // Le seuil est revérifié ici : Steam filtre sur une offre, pas forcément celle retenue.
      if (deal.discountPct < minDiscount) options.onDiscard?.("belowThreshold");
      else if (!catalog.has(deal.appid)) catalog.set(deal.appid, { deal, info });
    }
    // Avancer du nombre reçu : Steam peut rendre moins d'articles que demandé.
    start += items.length;
    if (start > maxItems) throw new SteamFormatError("Steam envoie plus de promos que le plafond de sécurité");
  } while (start < total);
  if (start < total * TOTAL_TOLERANCE) throw new SteamFormatError("liste de promos tronquée");
  if (start > 0 && readable === 0) throw new SteamFormatError("aucun article de promo n'est lisible");
  return [...catalog.values()];
}

export async function fetchDeals(http: JsonGetter, key: string, options: CatalogOptions = {}): Promise<Deal[]> {
  return (await fetchCatalog(http, key, options)).map((entry) => entry.deal);
}
