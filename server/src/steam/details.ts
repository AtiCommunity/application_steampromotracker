import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import type { GameInfo } from "./models.ts";
import { ITEMS_URL, itemsParams } from "./requests.ts";
import { asCount, asObject, type JsonObject } from "./values.ts";

export type { GameInfo } from "./models.ts";

// Adresse de base des images : à vérifier en ouvrant une image (voir docs/essai-steam.md).
const IMAGE_BASE = "https://shared.akamai.steamstatic.com/store_item_assets/";
// Valeur de « type » relevée dans les captures : 0 pour un jeu, 4 pour une extension.
const GAME_TYPE = 0;

function imageUrl(assets: JsonObject | null): string | null {
  const format = assets?.["asset_url_format"];
  const header = assets?.["header"];
  if (typeof format !== "string" || typeof header !== "string" || !format.includes("${FILENAME}")) return null;
  return IMAGE_BASE + format.replace("${FILENAME}", () => header);
}

export function parseGameInfo(item: unknown): GameInfo | null {
  const source = asObject(item);
  if (!source || source["success"] !== 1) return null;
  const appid = asCount(source["appid"]);
  const type = asCount(source["type"]);
  if (appid === null || type === null) return null;
  const tags = Array.isArray(source["tagids"]) ? source["tagids"] : [];
  const reviews = asObject(asObject(source["reviews"])?.["summary_filtered"]);
  const reviewCount = asCount(reviews?.["review_count"]) ?? 0;
  return {
    appid,
    tagIds: tags.map(asCount).filter((tag) => tag !== null),
    reviewPercent: reviewCount > 0 ? asCount(reviews?.["percent_positive"]) : null,
    reviewCount,
    imageUrl: imageUrl(asObject(source["assets"])),
    isGame: type === GAME_TYPE,
  };
}

export async function fetchGameInfo(
  http: JsonGetter,
  key: string,
  appids: readonly number[],
  options: { country?: string; language?: string; batchSize?: number;
    /** Appelée après chaque lot lu (numéro du lot, nombre de lots, jeux du lot), pour mesurer la lecture. */
    onBatch?: (batch: number, batches: number, size: number) => void } = {},
): Promise<Map<number, GameInfo>> {
  const { country = "FR", language = "french", batchSize = 100, onBatch } = options;
  const wanted = [...new Set(appids)];
  const infos = new Map<number, GameInfo>();
  for (let i = 0; i < wanted.length; i += batchSize) {
    const slice = wanted.slice(i, i + batchSize);
    const params = itemsParams(key, slice, { country, language });
    const response = asObject((await http.getJson(ITEMS_URL, params))["response"]);
    const items = response?.["store_items"];
    if (!Array.isArray(items)) throw new SteamFormatError("réponse de détails au format inconnu");
    for (const item of items) {
      const info = parseGameInfo(item);
      if (info) infos.set(info.appid, info);
    }
    onBatch?.(i / batchSize + 1, Math.ceil(wanted.length / batchSize), slice.length);
  }
  return infos;
}
