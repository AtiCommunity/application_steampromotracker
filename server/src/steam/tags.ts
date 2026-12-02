import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { TAGS_URL, tagsParams } from "./requests.ts";
import { asCount, asObject } from "./values.ts";

/** Les noms de toutes les étiquettes de la boutique, dans une langue de Steam (« french », « english »). */
export async function fetchTagNames(http: JsonGetter, key: string, language: string): Promise<Map<number, string>> {
  const body = await http.getJson(TAGS_URL, tagsParams(key, language));
  const list = asObject(body["response"])?.["tags"];
  const names = new Map<number, string>();
  for (const item of Array.isArray(list) ? list : []) {
    const tag = asObject(item);
    const id = asCount(tag?.["tagid"]);
    const name = tag?.["name"];
    if (id !== null && typeof name === "string" && name.trim() !== "") names.set(id, name);
  }
  if (names.size === 0) throw new SteamFormatError("aucune étiquette reçue");
  return names;
}
