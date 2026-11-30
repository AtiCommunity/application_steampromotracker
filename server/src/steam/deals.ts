import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import type { Deal } from "./models.ts";
import { DEALS_URL, dealsParams } from "./requests.ts";
import { asCount, asObject, type JsonObject } from "./values.ts";

export type { Deal } from "./models.ts";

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
function gameOffer(item: JsonObject): Omit<Deal, "appid" | "name"> | null {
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

export async function fetchDeals(
  http: JsonGetter,
  key: string,
  options: {
    country?: string;
    language?: string;
    minDiscount?: number;
    pageSize?: number;
    maxItems?: number;
    /** Appelé pour chaque article reçu et écarté ; sert au rapport d'essai. */
    onDiscard?: (reason: "unreadable" | "belowThreshold") => void;
  } = {},
): Promise<Deal[]> {
  const { country = "FR", language = "french", minDiscount = 50, pageSize = 500, maxItems = 2000 } = options;
  if (!Number.isInteger(minDiscount) || minDiscount < 50 || minDiscount > 100) {
    throw new RangeError("le seuil de remise doit être un entier de 50 à 100");
  }
  const deals = new Map<number, Deal>();
  let start = 0;
  let received = 0;
  let readable = 0;
  while (deals.size < maxItems) {
    const params = dealsParams(key, { country, language, minDiscount, start, count: pageSize });
    const response = asObject((await http.getJson(DEALS_URL, params))["response"]);
    const total = asCount(asObject(response?.["metadata"])?.["total_matching_records"]);
    if (!response || total === null) throw new SteamFormatError("réponse de promos au format inconnu");
    const items = response["store_items"];
    if (items !== undefined && !Array.isArray(items)) {
      throw new SteamFormatError("liste de promos au format inconnu");
    }
    if (items === undefined && start === 0 && total > 0) {
      throw new SteamFormatError("des promos sont annoncées mais la liste est absente");
    }
    if (!items || items.length === 0) break;
    received += items.length;
    for (const item of items) {
      const deal = parseDeal(item);
      if (!deal) {
        options.onDiscard?.("unreadable");
        continue;
      }
      readable++;
      if (deal.discountPct < minDiscount) options.onDiscard?.("belowThreshold");
      // Le seuil est revérifié ici : Steam filtre sur une offre, pas forcément celle retenue.
      if (deal.discountPct >= minDiscount && !deals.has(deal.appid) && deals.size < maxItems) {
        deals.set(deal.appid, deal);
      }
    }
    // Avancer du nombre reçu : Steam peut rendre moins d'articles que demandé.
    start += items.length;
    if (start >= total) break;
  }
  if (received > 0 && readable === 0) throw new SteamFormatError("aucun article de promo n'est lisible");
  return [...deals.values()];
}
