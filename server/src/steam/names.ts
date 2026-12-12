import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { ITEMS_URL, itemsParams } from "./requests.ts";
import { asCount, asObject } from "./values.ts";

/** Les noms de jeux dans une langue de Steam (« german »…), par lots ; un jeu sans nom reçu est absent du résultat. */
export async function fetchGameNames(
  http: JsonGetter, key: string, appids: readonly number[], language: string,
): Promise<Map<number, string>> {
  const body = await http.getJson(ITEMS_URL, itemsParams(key, appids, { country: "US", language, namesOnly: true }));
  const items = asObject(body["response"])?.["store_items"];
  if (!Array.isArray(items)) throw new SteamFormatError("réponse de noms au format inconnu");
  const names = new Map<number, string>();
  for (const item of items) {
    const source = asObject(item);
    const appid = asCount(source?.["appid"]);
    const name = source?.["name"];
    if (source?.["success"] === 1 && appid !== null && typeof name === "string" && name.trim() !== "") names.set(appid, name);
  }
  return names;
}
