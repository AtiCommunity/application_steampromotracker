import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { ITEMS_URL, itemsParams } from "./requests.ts";
import { asCount, asObject, type JsonObject } from "./values.ts";

/** « ended » seulement quand la réponse montre un prix sans remise ; le doute donne « unknown ». */
export type OfferStatus = "discounted" | "ended" | "unknown";

function priceStatus(offer: JsonObject): OfferStatus {
  if (asCount(offer["final_price_in_cents"]) === null) return "unknown";
  const raw = offer["discount_pct"];
  if (raw === undefined) return "ended";
  const pct = asCount(raw);
  if (pct === null || pct > 100) return "unknown";
  return pct === 0 ? "ended" : "discounted";
}

export function offerStatus(item: unknown): OfferStatus {
  const source = asObject(item);
  if (!source || source["success"] !== 1) return "unknown";
  const best = asObject(source["best_purchase_option"]);
  if (!best) return "unknown";
  if (!("bundleid" in best)) return priceStatus(best);
  const options = Array.isArray(source["purchase_options"]) ? source["purchase_options"] : [];
  const alone = options
    .map(asObject)
    .filter((o): o is JsonObject => o !== null && "packageid" in o && o["included_game_count"] === 1)
    .map(priceStatus);
  if (alone.includes("discounted")) return "discounted";
  return alone.includes("ended") ? "ended" : "unknown";
}

export async function fetchOfferStatuses(
  http: JsonGetter,
  key: string,
  appids: readonly number[],
  options: { country: string; language: string; batchSize?: number },
): Promise<Map<number, OfferStatus>> {
  const { country, language, batchSize = 100 } = options;
  const wanted = [...new Set(appids)];
  const statuses = new Map<number, OfferStatus>();
  for (let i = 0; i < wanted.length; i += batchSize) {
    const params = itemsParams(key, wanted.slice(i, i + batchSize), { country, language });
    const response = asObject((await http.getJson(ITEMS_URL, params))["response"]);
    const items = response?.["store_items"];
    if (!Array.isArray(items)) throw new SteamFormatError("réponse d'offres au format inconnu");
    for (const item of items) {
      const appid = asCount(asObject(item)?.["appid"]);
      if (appid !== null) statuses.set(appid, offerStatus(item));
    }
  }
  return statuses;
}
