/** Données inventées des essais de navigateur : aucun jeu ni compte réel. */
import type { Game, ListCategory, Profile, WeeksResponse } from "../../server/src/api.ts";

/** Les étiquettes de la boutique et leur identifiant. */
export const TAG_IDS: Record<string, number> = { Action: 19, Roguelike: 1719, Puzzle: 1664 };

export const PROFILE: Profile = {
  steamid: "76561190000000001", personaName: "Compte d'essai", country: "FR", detectedCountry: null, minDiscount: 50, locale: "fr",
  notifyFollow: true, notifyWishlist: true, notifyTaste: false, notifySite: false, notifyHour: 18, hideAdult: true,
  hasPersonalKey: false, personalKeyInvalid: false,
};

const COLLECTED = "2026-12-01T04:00:00.000Z";

// [remise, prix en centimes, avis]
const OFFERS: [number, number, number | null][] = [
  [75, 499, 92], [60, 1199, 88], [50, 999, 96], [85, 299, 81], [67, 659, 77], [90, 199, null], [55, 1349, 94], [70, 599, 85],
];

const NAMES = [
  "Jeu d'essai : le phare", "Jeu d'essai : l'archipel des cartographes", "Jeu d'essai : la serre", "Jeu d'essai : orbite",
  "Jeu d'essai : les horlogers", "Jeu d'essai : dérive", "Jeu d'essai : la longue traversée du désert de sel",
  "Jeu d'essai : atelier",
];

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")}€`;

const games: Game[] = OFFERS.map(([discountPct, finalCents, reviewPercent], index) => ({
  appid: 1000 + index, name: NAMES[index]!, discountPct, finalCents,
  originalCents: Math.round((finalCents * 100) / (100 - discountPct)), formattedPrice: euros(finalCents), country: "FR",
  imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/${1000 + index}.jpg`,
  reviewPercent, reviewCount: reviewPercent === null ? 0 : 4200 - index * 300, tags: ["Action", "Roguelike"],
  isNew: index < 5, followed: false, endedAt: index === 5 ? "2026-12-01T04:00:00.000Z" : null,
  endsAt: index === 0 ? "2030-12-08T18:00:00.000Z" : null, collectedAt: COLLECTED,
  storeUrl: `https://store.steampowered.com/app/${1000 + index}/`,
}));

/** Jeux que le compte possède et qui sont en promo : « À offrir ». */
const gifts: Game[] = [
  { ...games[0]!, appid: 3000, name: "Jeu d'essai : déjà possédé A", discountPct: 80, isNew: false,
    storeUrl: "https://store.steampowered.com/app/3000/" },
  { ...games[1]!, appid: 3001, name: "Jeu d'essai : déjà possédé B", discountPct: 60, isNew: false,
    storeUrl: "https://store.steampowered.com/app/3001/" },
];

/** Le catalogue de la semaine pour « Tout » : 120 jeux, dont 12 « Épopée ». */
const CATALOG: Game[] = Array.from({ length: 120 }, (_, i) => ({
  ...games[i % games.length]!, appid: 5000 + i, isNew: false, endedAt: null,
  name: i % 10 === 0 ? `Épopée du catalogue ${i}` : `Jeu du catalogue ${i}`,
  tags: i % 2 === 0 ? ["Action"] : ["Puzzle"], discountPct: 50 + (i % 5) * 10, storeUrl: `https://store.steampowered.com/app/${5000 + i}/`,
}));

const rated = (g: Game) => g.reviewPercent !== null;

/** Les listes de chaque catégorie, dans l'ordre « recommandé » (les promos finies à la fin sont placées par le serveur). */
const LATEST: Record<ListCategory, Game[]> = {
  forYou: games,
  topRated: games.filter(rated).sort((a, b) => b.reviewPercent! - a.reviewPercent!),
  discounts: games.filter((g) => rated(g) && g.reviewPercent! >= 70).sort((a, b) => b.discountPct - a.discountPct),
  news: games.filter((g) => g.isNew),
  ending: [],
  gifts,
  owned: [],
  all: [...games, ...CATALOG],
  followed: [],
  wishlist: [],
};

/** Semaine d'avant : trois jeux, tout relève de « Pour vous » et de « Tout ». */
const OLDER: Record<ListCategory, Game[]> = {
  forYou: games.slice(0, 3), topRated: [], discounts: [], news: [], ending: [], gifts: [], owned: [], all: games.slice(0, 3), followed: [], wishlist: [],
};

export const LISTS: Record<string, Record<ListCategory, Game[]>> = { "2026-11-30": LATEST, "2026-11-23": OLDER };

export const WEEKS: WeeksResponse = {
  weeks: [{ weekStart: "2026-11-30", count: LATEST.all.length }, { weekStart: "2026-11-23", count: 3 }],
  minDiscount: 50, lastSuccessAt: COLLECTED, lastFailure: null, libraryWarning: null,
};
