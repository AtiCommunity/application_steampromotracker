import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { ITEMS_URL, itemsParams } from "./requests.ts";
import { asObject, type JsonObject } from "./values.ts";
import type { GameMedia, GameTrailer } from "../api.ts";

export type { GameMedia } from "../api.ts";

// Formes de la réponse de GetItems relevées dans des exemples publics (voir docs/essai-steam.md) : tout ce qui n'y ressemble pas est ignoré.
export const IMAGE_HOST = "shared.akamai.steamstatic.com";
export const VIDEO_HOST = "video.akamai.steamstatic.com";
const IMAGE_BASE = `https://${IMAGE_HOST}/store_item_assets/`;
// Les vidéos : « store_trailers/<appid>/<id>/<empreinte>/<date>/<fichier> » (le « steam/apps/ » de trailer_url_format ne vaut que pour les affiches).
const VIDEO_BASE = `https://${VIDEO_HOST}/store_trailers/`;
const MAX_TRAILERS = 5;
const MAX_SCREENSHOTS = 20;
const TYPES = ["video/mp4", "video/webm"] as const;
const HLS = "application/vnd.apple.mpegurl";

const list = (value: unknown): JsonObject[] =>
  (Array.isArray(value) ? value : []).map(asObject).filter((o): o is JsonObject => o !== null);
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

/** Une adresse construite sur la base, jamais une adresse reçue telle quelle : seuls les deux hôtes de Steam passent. */
function safe(base: string, path: string): string | null {
  if (path.startsWith("/") || path.includes("..") || /^[a-z]+:/i.test(path) || path.startsWith("//")) return null;
  try {
    const url = new URL(base + path);
    return url.protocol === "https:" && url.host === new URL(base).host ? url.href : null;
  } catch { return null; }
}

function join(base: string, format: string | null, filename: unknown): string | null {
  const name = text(filename);
  if (name === null) return null;
  const path = format === null ? name : format.includes("${FILENAME}") ? format.replace("${FILENAME}", () => name) : null;
  return path === null ? null : safe(base, path);
}

/** Le paramètre de version (« ?t=… ») de trailer_url_format, repris sur les fichiers vidéo. */
const versionOf = (format: string | null) => (format?.match(/\?t=\d+$/) ?? [""])[0];

function parseTrailer(item: JsonObject): GameTrailer | null {
  const format = text(item["trailer_url_format"]);
  const version = versionOf(format);
  const video = (file: JsonObject) => {
    const name = text(file["filename"]);
    return name === null ? null : safe(VIDEO_BASE, name + version);
  };
  const sources: GameTrailer["sources"] = [];
  const progressive = (key: string) => {
    for (const file of list(item[key])) {
      const type = TYPES.find((t) => t === file["type"]);
      const src = type && video(file);
      if (type && src) sources.push({ src, type });
    }
  };
  // Le meilleur d'abord : fichier 480p, flux adaptatif HLS, fichier haute définition, enfin la micro-vidéo (courte boucle).
  progressive("trailer_480p");
  const adaptive = list(item["adaptive_trailers"]).map((a) => text(a["cdn_path"])).filter((p): p is string => p !== null);
  const dir = adaptive[0]?.replace(/[^/]*$/, "");
  const playlist = adaptive.find((p) => p.endsWith(".m3u8")) ?? (dir ? `${dir}hls_264_master.m3u8` : null);
  const hls = playlist && safe(VIDEO_BASE, playlist + version);
  if (hls) sources.push({ src: hls, type: HLS });
  progressive("trailer_max");
  progressive("microtrailer");
  if (sources.length === 0) return null;
  return { name: text(item["trailer_name"]) ?? "", poster: join(IMAGE_BASE, format, item["screenshot_medium"]), sources };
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
