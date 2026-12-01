import type { Game, Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";

export const profile = (over: Partial<Profile> = {}): Profile => ({
  steamid: "76561190000000001", personaName: "Joueuse A", country: "FR", minDiscount: 50, locale: "fr",
  hasPersonalKey: false, personalKeyInvalid: false, ...over,
});

export const game = (over: Partial<Game> = {}): Game => {
  const appid = over.appid ?? 10;
  return {
    appid, name: `Jeu ${appid}`, discountPct: 75, finalCents: 499, originalCents: 1999, formattedPrice: "4,99€",
    country: "FR", imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/${appid}.jpg`,
    reviewPercent: 92, reviewCount: 3412, tags: [], isNew: false, forYou: true, topRated: false, topDiscount: false, endedAt: null, endsAt: null,
    collectedAt: "2026-12-01T04:00:00.000Z", storeUrl: `https://store.steampowered.com/app/${appid}/`, ...over,
  };
};

export const weeks = (over: Partial<WeeksResponse> = {}): WeeksResponse => ({
  weeks: [{ weekStart: "2026-11-30", count: 2 }], minDiscount: 50, lastSuccessAt: "2026-12-01T04:00:00.000Z",
  lastFailure: null, libraryWarning: null, ...over,
});

export const week = (
  weekStart = "2026-11-30", games: Game[] = [game({ appid: 10 }), game({ appid: 20 })], ranked = true,
  gifts: Game[] = [],
): WeekResponse => ({ weekStart, ranked, minDiscount: 50, hidden: 0, games, gifts, taste: true });
