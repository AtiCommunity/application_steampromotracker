/** Données inventées des essais de navigateur : aucun jeu ni compte réel. */
import type { Game, Profile, WeekResponse, WeeksResponse } from "../../server/src/api.ts";

export const PROFILE: Profile = {
  steamid: "76561190000000001", personaName: "Compte d'essai", country: "FR", minDiscount: 50, locale: "fr",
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
  isNew: index < 5, forYou: true, topRated: reviewPercent !== null,
  topDiscount: reviewPercent !== null && reviewPercent >= 70, endedAt: index === 5 ? "2026-12-01T04:00:00.000Z" : null,
  endsAt: index === 0 ? "2026-12-08T18:00:00.000Z" : null, collectedAt: COLLECTED,
  storeUrl: `https://store.steampowered.com/app/${1000 + index}/`,
}));

/** Jeux que le compte possède et qui sont en promo : « À offrir ». */
const gifts: Game[] = [
  { ...games[0]!, appid: 3000, name: "Jeu d'essai : déjà possédé A", discountPct: 80, forYou: false, topRated: false, topDiscount: false, isNew: false,
    storeUrl: "https://store.steampowered.com/app/3000/" },
  { ...games[1]!, appid: 3001, name: "Jeu d'essai : déjà possédé B", discountPct: 60, forYou: false, topRated: false, topDiscount: false, isNew: false,
    storeUrl: "https://store.steampowered.com/app/3001/" },
];

/** Le catalogue de la semaine pour « Tout » : 120 jeux, dont 12 « Épopée ». */
export const CATALOG: Game[] = Array.from({ length: 120 }, (_, i) => ({
  ...games[i % games.length]!, appid: 5000 + i, forYou: false, topRated: false, topDiscount: false, isNew: false, endedAt: null,
  name: i % 10 === 0 ? `Épopée du catalogue ${i}` : `Jeu du catalogue ${i}`,
  discountPct: 50 + (i % 5) * 10, storeUrl: `https://store.steampowered.com/app/${5000 + i}/`,
}));

export const WEEKS: WeeksResponse = {
  weeks: [{ weekStart: "2026-11-30", count: games.length }, { weekStart: "2026-11-23", count: 3 }],
  minDiscount: 50, lastSuccessAt: COLLECTED, lastFailure: null, libraryWarning: null,
};

export const WEEK: Record<string, WeekResponse> = {
  "2026-11-30": { weekStart: "2026-11-30", ranked: true, minDiscount: 50, hidden: 0, games, gifts, taste: true },
  // Semaine d'avant les catégories : tout relève de « Pour vous ».
  "2026-11-23": { weekStart: "2026-11-23", ranked: false, minDiscount: 50, hidden: 0,
    games: games.slice(0, 3).map((g) => ({ ...g, topRated: false, topDiscount: false })), gifts: [], taste: true },
};
