import type { Game, HomeResponse, ListResponse, PublicHomeResponse, Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";

export const profile = (over: Partial<Profile> = {}): Profile => ({
  steamid: "76561190000000001", personaName: "Joueuse A", country: "FR", detectedCountry: null, minDiscount: 50, locale: "fr",
  notifyFollow: true, notifyWishlist: true, notifyTaste: false, notifySite: false, notifyHour: 18, hideAdult: true,
  hasPersonalKey: false, personalKeyInvalid: false, ...over,
});

export const game = (over: Partial<Game> = {}): Game => {
  const appid = over.appid ?? 10;
  return {
    appid, name: `Jeu ${appid}`, discountPct: 75, finalCents: 499, originalCents: 1999, formattedPrice: "4,99€",
    country: "FR", imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/${appid}.jpg`,
    reviewPercent: 92, reviewCount: 3412, tags: [], isNew: false, followed: false, endedAt: null, endsAt: null,
    collectedAt: "2026-12-01T04:00:00.000Z", storeUrl: `https://store.steampowered.com/app/${appid}/`, ...over,
  };
};

export const weeks = (over: Partial<WeeksResponse> = {}): WeeksResponse => ({
  weeks: [{ weekStart: "2026-11-30", count: 2 }], minDiscount: 50, lastSuccessAt: "2026-12-01T04:00:00.000Z",
  lastFailure: null, libraryWarning: null, ...over,
});

/** Une semaine : `games` sont les jeux de l'accueil (« Pour vous »), `over` règle le reste. */
export const week = (
  weekStart = "2026-11-30", games: Game[] = [game({ appid: 10 }), game({ appid: 20 })], over: Partial<WeekResponse> = {},
): WeekResponse => ({
  weekStart, minDiscount: 50, total: games.length, hidden: 0, taste: true, wishlistState: "ok",
  leads: { forYou: games, topRated: [], discounts: [], news: [], ending: [], gifts: [], wishlist: [], followed: [] }, ...over,
});

/** Une page d'une catégorie. */
export const page = (games: Game[], total = games.length): ListResponse => ({ total, games });

/** L'aperçu d'un visiteur : trois rubriques, `over` règle le reste. */
export const publicHome = (over: Partial<PublicHomeResponse> = {}): PublicHomeResponse => ({
  weekStart: "2026-11-30", country: "FR", locale: "fr", countries: ["FR", "US"],
  leads: { discounts: [game({ appid: 1 }), game({ appid: 2 })], topRated: [game({ appid: 3 })], news: [game({ appid: 4, isNew: true })], ending: [] },
  ...over,
});

/** Ce que `/api/home` rend à l'arrivée d'un compte : son profil, ses semaines et la plus récente. */
export const home = (over: Partial<Profile> = {}): HomeResponse => ({ profile: profile(over), weeks: weeks(), week: week() });
