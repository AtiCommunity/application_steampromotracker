import { SteamFormatError } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { WISHLIST_URL, wishlistParams } from "./requests.ts";
import { asCount, asObject } from "./values.ts";

const unknownFormat = () => new SteamFormatError("réponse de liste de souhaits au format inconnu");

/**
 * Les appid de la liste de souhaits, ou null si elle est inaccessible (réponse vide).
 * Forme SUPPOSÉE, non vérifiée : { response: { items: [{ appid }] } }. Toute la lecture de la forme est ici.
 */
export async function fetchWishlist(http: JsonGetter, key: string, steamid: string): Promise<number[] | null> {
  const response = asObject((await http.getJson(WISHLIST_URL, wishlistParams(key, steamid)))["response"]);
  if (!response) throw unknownFormat();
  if (Object.keys(response).length === 0) return null;
  const items = response["items"];
  if (!Array.isArray(items)) throw unknownFormat();
  return items.map((item) => {
    const appid = asCount(asObject(item)?.["appid"]);
    // Un identifiant manquant fausserait « déjà souhaité » : on refuse toute la liste.
    if (appid === null) throw unknownFormat();
    return appid;
  });
}
