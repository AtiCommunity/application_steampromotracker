import { SteamError, SteamFormatError, SteamKeyRejected, SteamUnavailable } from "../../src/steam/errors.ts";
import type { JsonGetter } from "../../src/steam/http.ts";
import { DEALS_URL, ITEMS_URL, LIBRARY_URL, PLAYERS_URL, TAGS_URL, WISHLIST_URL } from "../../src/steam/requests.ts";

export type Stage = "catalog" | "page2" | "library" | "wishlist" | "details" | "check";

const offer = (discount_pct: number | undefined) => ({
  final_price_in_cents: 400, original_price_in_cents: 1000, formatted_final_price: "4,00€",
  ...(discount_pct === undefined ? {} : { discount_pct }),
});
const item = (appid: number, discount: number | undefined) => ({
  appid, name: `Jeu ${appid}`, success: 1, type: 0, tagids: [1],
  reviews: { summary_filtered: { review_count: 1000 + appid, percent_positive: 80 } },
  best_purchase_option: offer(discount),
});

/** API Steam simulée : chaque champ se modifie entre deux collectes. */
export class FakeSteamApi implements JsonGetter {
  /** appid → remise des jeux en promo. */
  deals = new Map<number, number>();
  owned = [{ appid: 900, name: "Possédé", playtime_forever: 100 }];
  /** Clés pour lesquelles la bibliothèque est inaccessible. */
  hidden = new Set<string>();
  /** Liste de souhaits (forme supposée, non vérifiée) ; hiddenWishlist : clés pour lesquelles elle est privée. */
  wishlist: number[] = [];
  hiddenWishlist = new Set<string>();
  rejected = new Set<string>();
  /** Réponse de vérification des offres hors catalogue ; absent : réponse inexploitable. */
  offers = new Map<number, "ended" | "discounted">();
  failure: { stage: Stage; error: SteamError } | null = null;
  pageSize = 500;
  /** Étiquettes et avis propres à un jeu, à la place de ceux de tous les autres. */
  profiles = new Map<number, { tag: number; percent: number; reviews: number }>();
  calls: { url: string; key: string; ids: number[] }[] = [];
  /** Faux : la table des étiquettes est en panne (le relevé du catalogue doit continuer). */
  tagsDown = false;
  onCall: (url: string) => Promise<void> = async () => {};

  constructor(appids: number[] = []) {
    for (const appid of appids) this.deals.set(appid, 60);
  }

  fail(stage: Stage, error: SteamError = new SteamUnavailable("panne simulée")) {
    this.failure = { stage, error };
  }

  #check(stage: Stage) {
    if (this.failure?.stage === stage) throw this.failure.error;
  }

  #profiled(base: ReturnType<typeof item>) {
    const profile = this.profiles.get(base.appid);
    if (!profile) return base;
    return { ...base, tagids: [profile.tag],
      reviews: { summary_filtered: { review_count: profile.reviews, percent_positive: profile.percent } } };
  }

  async getJson(url: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const input = params["input_json"] ? JSON.parse(params["input_json"]) : null;
    const ids: number[] = input?.ids?.map((i: { appid: number }) => i.appid) ?? [];
    this.calls.push({ url, key: params["key"]!, ids });
    await this.onCall(url);
    if (this.rejected.has(params["key"]!)) throw new SteamKeyRejected("clé refusée");
    if (url === DEALS_URL) {
      const start: number = input.query.start;
      this.#check(start === 0 ? "catalog" : "page2");
      const page = [...this.deals].slice(start, start + this.pageSize);
      return { response: { metadata: { total_matching_records: this.deals.size },
        store_items: page.map(([appid, pct]) => this.#profiled(item(appid, pct))) } };
    }
    if (url === LIBRARY_URL) {
      this.#check("library");
      if (this.hidden.has(params["key"]!)) return { response: {} };
      return { response: { game_count: this.owned.length, games: this.owned } };
    }
    if (url === WISHLIST_URL) {
      this.#check("wishlist");
      if (this.hiddenWishlist.has(params["key"]!)) return { response: {} };
      return { response: { items: this.wishlist.map((appid) => ({ appid })) } };
    }
    if (url === ITEMS_URL) {
      const details = ids.some((id) => this.owned.some((g) => g.appid === id));
      this.#check(details ? "details" : "check");
      return { response: { store_items: ids.map((id) => {
        if (details) return this.#profiled(item(id, undefined));
        const state = this.offers.get(id);
        return state ? item(id, state === "ended" ? undefined : 40) : { appid: id, success: 15 };
      }) } };
    }
    if (url === TAGS_URL) {
      if (this.tagsDown) throw new SteamUnavailable("panne");
      const suffix = params["language"] === "french" ? "" : " (en)";
      return { response: { tags: [1, 2, 3].map((tagid) => ({ tagid, name: `Étiquette ${tagid}${suffix}` })) } };
    }
    if (url === PLAYERS_URL) return { response: { players: [] } };
    throw new SteamFormatError("adresse inattendue");
  }
}
