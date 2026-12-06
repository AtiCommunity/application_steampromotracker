import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { ITEMS_URL, itemsParams } from "./requests.ts";
import { asObject, type JsonObject } from "./values.ts";
import type { GameMedia, GameTrailer } from "../api.ts";

export type { GameMedia } from "../api.ts";

// Formes SUPPOSÉES de la réponse de GetItems (voir docs/essai-steam.md) : tout ce qui n'y ressemble pas est ignoré.
export const IMAGE_HOST = "shared.akamai.steamstatic.com";
// Forme relevée dans des exemples publics de réponses (trailer_url_format « steam/apps/${FILENAME}?t=… ») : les vidéos
// sont sous la même base que les images. Reste à confirmer sur le serveur (docs/essai-steam.md).
const IMAGE_BASE = `https://${IMAGE_HOST}/store_item_assets/`;
const VIDEO_BASE = IMAGE_BASE;
const MAX_TRAILERS = 5;
const MAX_SCREENSHOTS = 20;
const TYPES = ["video/mp4", "video/webm"] as const;

const list = (value: unknown): JsonObject[] =>
  (Array.isArray(value) ? value : []).map(asObject).filter((o): o is JsonObject => o !== null);
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

/** Une adresse construite sur la base, jamais une adresse reçue telle quelle : seuls les deux hôtes de Steam passent. */
function join(base: string, format: string | null, filename: unknown): string | null {
  const name = text(filename);
  if (name === null) return null;
  const path = format === null ? name : format.includes("${FILENAME}") ? format.replace("${FILENAME}", () => name) : null;
  if (path === null || path.startsWith("/") || path.includes("..") || /^[a-z]+:/i.test(path) || path.startsWith("//")) return null;
  try {
    const url = new URL(base + path);
    return url.protocol === "https:" && url.host === new URL(base).host ? url.href : null;
  } catch { return null; }
}

function parseTrailer(item: JsonObject): GameTrailer | null {
  const format = text(item["trailer_url_format"]);
  // Les flux adaptatifs (« adaptive_trailers », .mpd) ne sont pas lus ; la micro-vidéo (courte boucle) ne sert qu'à défaut.
  for (const key of ["trailer_480p", "trailer_max", "microtrailer"]) {
    for (const file of list(item[key])) {
      const type = TYPES.find((t) => t === file["type"]);
      const src = type && join(VIDEO_BASE, format, file["filename"]);
      if (!type || !src) continue;
      return { name: text(item["trailer_name"]) ?? "", poster: join(VIDEO_BASE, format, item["screenshot_medium"]), src, type };
    }
  }
  return null;
}

export function parseGameMedia(item: unknown): GameMedia {
  const source = asObject(item);
  const media: GameMedia = { trailers: [], screenshots: [] };
  if (!source) return media;
  const trailers = asObject(source["trailers"]);
  for (const raw of [...list(trailers?.["highlights"]), ...list(trailers?.["other_trailers"])]) {
    const trailer = parseTrailer(raw);
    if (trailer) media.trailers.push(trailer);
    if (media.trailers.length >= MAX_TRAILERS) break;
  }
  // « mature_content_screenshots » n'est jamais lu : ces captures ne sont pas pour tout public.
  const shots = asObject(source["screenshots"]);
  for (const raw of list(shots?.["all_ages_screenshots"])) {
    const format = text(raw["asset_url_format"]) ?? text(shots?.["asset_url_format"]);
    const full = join(IMAGE_BASE, format, raw["filename"]);
    if (!full) continue;
    media.screenshots.push({ thumb: full, full });
    if (media.screenshots.length >= MAX_SCREENSHOTS) break;
  }
  return media;
}

/** Les médias d'un jeu ; `null` : Steam ne connaît pas ce jeu. */
export async function fetchGameMedia(http: JsonGetter, key: string, appid: number, country = "FR"): Promise<GameMedia | null> {
  const params = itemsParams(key, [appid], { country, language: "english", media: true });
  const response = asObject((await http.getJson(ITEMS_URL, params))["response"]);
  const items = response?.["store_items"];
  if (!Array.isArray(items)) throw new SteamFormatError("réponse de médias au format inconnu");
  const found = items.map(asObject).find((i) => i?.["appid"] === appid && i["success"] === 1);
  return found ? parseGameMedia(found) : null;
}
