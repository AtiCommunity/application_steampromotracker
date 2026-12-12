/**
 * Données fictives du serveur de test : pures, déterministes, sans base ni Steam.
 * Les noms, prix, avis et dates sont inventés ; les numéros d'étiquettes de contenu adulte sont ceux de `selection/adult.ts`.
 */
import type { Country } from "../api.ts";
import { STORES } from "../catalog/stores.ts";

export const DEMO_FIRST_APPID = 9_000_001;
export const DEMO_GAME_COUNT = 120;
/** Semaines d'historique avant la semaine en cours. */
export const DEMO_PAST_WEEKS = 52;

export interface DemoTag { id: number; fr: string; en: string }
export const DEMO_TAGS: readonly DemoTag[] = [
  { id: 19, fr: "Action", en: "Action" }, { id: 21, fr: "Aventure", en: "Adventure" },
  { id: 122, fr: "JDR", en: "RPG" }, { id: 599, fr: "Simulation", en: "Simulation" },
  { id: 9, fr: "Stratégie", en: "Strategy" }, { id: 597, fr: "Décontracté", en: "Casual" },
  { id: 492, fr: "Indépendant", en: "Indie" }, { id: 1662, fr: "Survie", en: "Survival" },
  { id: 1667, fr: "Horreur", en: "Horror" }, { id: 4182, fr: "Un joueur", en: "Singleplayer" },
  { id: 3859, fr: "Multijoueur", en: "Multiplayer" }, { id: 1742, fr: "Histoire riche", en: "Story Rich" },
  { id: 12095, fr: "Contenu sexuel", en: "Sexual Content" }, { id: 6650, fr: "Nudité", en: "Nudity" },
  { id: 24904, fr: "NSFW", en: "NSFW" }, { id: 9130, fr: "Hentai", en: "Hentai" },
  { id: 4004, fr: "Incrémental", en: "Incremental" },
];
/** Rare dans la bibliothèque fictive : sert à montrer les envies du moment (« Pour vous »). */
const INCREMENTAL_TAG = 4004;
const COMMON_TAGS = DEMO_TAGS.slice(0, 12).map((t) => t.id);

const ADJECTIVES = [
  ["Forgotten", "Oublié"], ["Distant", "Lointain"], ["Lost", "Perdu"], ["Wild", "Sauvage"], ["Phantom", "Fantôme"],
  ["Crystal", "Cristallin"], ["Clockwork", "Mécanique"], ["Nocturnal", "Nocturne"], ["Eternal", "Éternel"], ["Broken", "Brisé"],
] as const;
const NOUNS = [
  ["Kingdom", "Royaume"], ["Journey", "Voyage"], ["Dungeon", "Donjon"], ["Labyrinth", "Labyrinthe"],
  ["Empire", "Empire"], ["Orchard", "Verger"], ["Lighthouse", "Phare"], ["Tournament", "Tournoi"],
  ["Shipyard", "Chantier"], ["Archipelago", "Archipel"], ["Trail", "Sentier"], ["Workshop", "Atelier"],
] as const;
const BASE_PRICES_EUR_CENTS = [49, 299, 499, 999, 1499, 1999, 2999, 3999, 5999, 11999];
const REVIEW_COUNTS = [12, 85, 430, 2600, 18000, 140000];
const DISCOUNTS = [1, 10, 15, 20, 25, 33, 40, 50, 60, 67, 75, 80, 90];

export interface DemoGame {
  index: number;
  appid: number;
  nameEn: string;
  nameFr: string;
  tagIds: number[];
  reviewPercent: number | null;
  reviewCount: number;
  baseEurCents: number;
  hasCover: boolean;
}

/** Nombre pseudo-aléatoire stable dans [0, 1[ pour un couple d'entiers. */
export function unit(a: number, b: number): number {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4_294_967_296;
}

function tagsOf(i: number): number[] {
  if (i % 17 === 5) return [];
  const count = 2 + (i % 5);
  const tags = Array.from({ length: count }, (_, k) => COMMON_TAGS[(i * 3 + k) % COMMON_TAGS.length]!);
  if (i % 10 === 3) tags.push(INCREMENTAL_TAG);
  if (i % 11 === 0) tags.push(12095);
  if (i % 29 === 0) tags.push(6650, 24904);
  if (i % 53 === 0) tags.push(9130);
  return tags;
}

function reviewOf(i: number): Pick<DemoGame, "reviewPercent" | "reviewCount"> {
  if (i % 9 === 0) return { reviewPercent: null, reviewCount: 0 };
  if (i % 9 === 1) return { reviewPercent: 35, reviewCount: 42 };
  return { reviewPercent: 55 + ((i * 7) % 44), reviewCount: REVIEW_COUNTS[i % 6]! };
}

export function demoGames(): DemoGame[] {
  return Array.from({ length: DEMO_GAME_COUNT }, (_, i) => ({
    index: i,
    appid: DEMO_FIRST_APPID + i,
    nameEn: `${ADJECTIVES[i % 10]![0]} ${NOUNS[Math.floor(i / 10)]![0]}`,
    nameFr: `${NOUNS[Math.floor(i / 10)]![1]} ${ADJECTIVES[i % 10]![1]}`,
    tagIds: tagsOf(i),
    ...reviewOf(i),
    baseEurCents: BASE_PRICES_EUR_CENTS[i % 10]!,
    hasCover: i % 10 !== 3,
  }));
}

export const nameOf = (game: DemoGame, country: Country): string => (country === "FR" ? game.nameFr : game.nameEn);

/** Quand finit la promo de la semaine en cours. « stale » : la date est passée mais rien ne l'a constaté. */
export type Ending = "3h" | "1d" | "2d" | "4d" | "6d" | "none" | "ended" | "stale";
const ENDINGS: readonly Ending[] = ["3h", "1d", "2d", "none", "4d", "ended", "6d", "4d"];

export interface WeekState {
  onSale: boolean;
  discountPct: number;
  ending: Ending;
  /** Absent du premier relevé de la semaine, présent au dernier. */
  isNew: boolean;
}

const OFF: WeekState = { onSale: false, discountPct: 0, ending: "none", isNew: false };

/** L'état d'un jeu à la semaine `w` (0 : en cours, 1 : la précédente…). */
export function weekState(game: DemoGame, w: number): WeekState {
  const i = game.index;
  const pattern = i % 6;
  if (w === 0) {
    if (i % 8 === 4) return OFF;
    let discountPct = DISCOUNTS[Math.floor(unit(i, 0) * DISCOUNTS.length)]!;
    if (pattern === 5) discountPct = 75;
    if (pattern === 2) discountPct = 82;
    if (i % 40 === 7) discountPct = 100;
    const ending = i % 16 === 15 ? "stale" : ENDINGS[i % 8]!;
    return { onSale: true, discountPct, ending, isNew: i % 7 === 2 && ending !== "ended" };
  }
  const roll = unit(i, w);
  const past = { ending: "none" as const, isNew: false };
  // Les grandes soldes saisonnières (une semaine sur 13) : presque tout est en promo, à gros prix cassés.
  if (w % 13 === 5 && pattern !== 0) {
    return { onSale: true, discountPct: DISCOUNTS[7 + Math.floor(unit(w, i + 500) * 6)]!, ...past };
  }
  switch (pattern) {
    case 0: return OFF;
    case 1: return roll < 0.7 ? { onSale: true, discountPct: DISCOUNTS[Math.floor(unit(w, i) * DISCOUNTS.length)]!, ...past } : OFF;
    case 2: return { onSale: true, discountPct: Math.max(10, 82 - w * 6), ...past };
    case 3: return roll < 0.3 ? { onSale: true, discountPct: DISCOUNTS[Math.floor(unit(w, i) * DISCOUNTS.length)]!, ...past } : OFF;
    case 4: return { onSale: true, discountPct: DISCOUNTS[Math.floor(unit(w, i) * 8)]!, ...past };
    default: return { onSale: true, discountPct: DISCOUNTS[Math.floor(unit(w, i) * 4)]!, ...past };
  }
}

/** Devise de chaque magasin fictif, avec un taux approximatif depuis l'euro (inventé, pour des prix plausibles). */
const RATES: Record<Country, number> = {
  FR: 1, US: 1.1, GB: 0.85, CA: 1.5, AU: 1.7, CH: 0.95, PL: 4.3, BR: 6, JP: 165, DE: 1, NO: 11.5, ID: 17500, MY: 5, PH: 63,
  SG: 1.45, TH: 38, VN: 28000, KR: 1500, TR: 36, UA: 45, MX: 21, NZ: 1.85, CN: 7.8, IN: 92, CL: 1050, PE: 4.1, CO: 4700,
  ZA: 20, HK: 8.6, TW: 35, SA: 4.1, AE: 4, IL: 4, KZ: 540, KW: 0.34, QA: 4, CR: 560, UY: 44, RU: 100,
};
const LOCALES: Partial<Record<Country, string>> = {
  FR: "fr-FR", GB: "en-GB", CA: "en-CA", AU: "en-AU", CH: "fr-CH", PL: "pl-PL", BR: "pt-BR", JP: "ja-JP", DE: "de-DE",
};
/** Monnaies dont le prix se compte en unités entières, sans centièmes. */
const WHOLE_UNITS = new Set(["JPY", "KRW", "VND", "IDR", "CLP", "COP", "KZT", "CRC", "HUF"]);
export const CURRENCIES = Object.fromEntries((Object.keys(STORES) as Country[]).map((country) => [country, {
  code: STORES[country].currency, rate: RATES[country], locale: LOCALES[country] ?? "en-US",
}])) as Record<Country, { code: string; rate: number; locale: string }>;

export interface Price { originalCents: number; finalCents: number; formattedPrice: string }

/** Les prix sont en centièmes de la devise, y compris le yen (comme `formatPrice` du web : centimes ÷ 100). */
export function priceOf(country: Country, baseEurCents: number, discountPct: number): Price {
  const { code, rate, locale } = CURRENCIES[country];
  const whole = WHOLE_UNITS.has(code) ? 100 : 1;
  const round = (cents: number) => Math.round(cents / whole) * whole;
  const originalCents = round((baseEurCents * rate));
  const finalCents = round((originalCents * (100 - discountPct)) / 100);
  const formattedPrice = new Intl.NumberFormat(locale, { style: "currency", currency: code }).format(finalCents / 100);
  return { originalCents, finalCents, formattedPrice };
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** La fin de promo de la semaine en cours, relative à « maintenant » ; `null` : aucune date annoncée. */
export function endsAtOf(ending: Ending, now: Date): Date | null {
  const at = (ms: number) => new Date(now.getTime() + ms);
  switch (ending) {
    case "3h": return at(3 * HOUR_MS);
    case "1d": return at(20 * HOUR_MS);
    case "2d": return at(2 * DAY_MS);
    case "4d": return at(4 * DAY_MS);
    case "6d": return at(6 * DAY_MS);
    case "ended": return at(-2 * HOUR_MS);
    case "stale": return at(-1 * HOUR_MS);
    case "none": return null;
  }
}
