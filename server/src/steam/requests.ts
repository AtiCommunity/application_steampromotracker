/** Adresses et paramètres des appels à Steam, partagés par le module et le script de capture. */
const API = "https://api.steampowered.com";
export const DEALS_URL = `${API}/IStoreQueryService/Query/v1/`;
export const LIBRARY_URL = `${API}/IPlayerService/GetOwnedGames/v1/`;
// Point d'accès SUPPOSÉ, non vérifié sur un vrai compte (voir docs/essai-steam.md).
export const WISHLIST_URL = `${API}/IWishlistService/GetWishlist/v1/`;
export const PLAYERS_URL = `${API}/ISteamUser/GetPlayerSummaries/v2/`;
export const ITEMS_URL = `${API}/IStoreBrowseService/GetItems/v1/`;
export const TAGS_URL = `${API}/IStoreService/GetTagList/v1/`;

const DATA_REQUEST = {
  include_assets: true,
  include_reviews: true,
  include_tag_count: 20,
  include_basic_info: true,
  include_all_purchase_options: true,
};

const context = (country: string, language: string) => ({ language, country_code: country });

export function dealsParams(
  key: string,
  options: { country: string; language: string; minDiscount: number; start: number; count: number },
): Record<string, string> {
  const query = {
    query: {
      start: options.start,
      count: options.count,
      sort: 21,
      filters: {
        released_only: true,
        type_filters: { include_games: true },
        price_filters: { min_discount_percent: options.minDiscount },
      },
    },
    context: context(options.country, options.language),
    data_request: DATA_REQUEST,
  };
  return { key, input_json: JSON.stringify(query) };
}

export function libraryParams(key: string, steamid: string): Record<string, string> {
  return { key, steamid, include_appinfo: "1", include_played_free_games: "1", format: "json" };
}

export function wishlistParams(key: string, steamid: string): Record<string, string> {
  return { key, steamid };
}

export function itemsParams(
  key: string,
  appids: readonly number[],
  options: { country: string; language: string; media?: boolean; namesOnly?: boolean },
): Record<string, string> {
  const request = {
    ids: appids.map((appid) => ({ appid })),
    context: context(options.country, options.language),
    data_request: options.media ? { include_screenshots: true, include_trailers: true }
      : options.namesOnly ? { include_basic_info: true } : DATA_REQUEST,
  };
  return { key, input_json: JSON.stringify(request) };
}

export function playersParams(key: string, steamid: string): Record<string, string> {
  return { key, steamids: steamid, format: "json" };
}

export function tagsParams(key: string, language: string): Record<string, string> {
  return { key, language };
}
