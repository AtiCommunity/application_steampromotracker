import type { Locale } from "../api.ts";

export interface DigestGame {
  name: string;
  discount: number;
}

/** Rubriques du site (réglage « Rubriques du site »), dans l'ordre d'affichage après les rubriques personnelles. */
export const SITE_ORDER = ["news", "discounts", "topRated", "ending"] as const;
export type SiteKind = (typeof SITE_ORDER)[number];
/** `total` : les jeux de la rubrique ; la ligne en nomme deux et compte le reste. */
export interface SiteGroup { games: DigestGame[]; total: number }

export interface DigestGroups {
  taste: DigestGame[];
  wishlist: DigestGame[];
  follow: DigestGame[];
  site?: Partial<Record<SiteKind, SiteGroup>>;
}

/** Ordre du résumé : les goûts d'abord, puis la liste de souhaits, puis les suivis. */
export const DIGEST_ORDER = ["taste", "wishlist", "follow"] as const;

const DIGEST_URLS = {
  follow: "/?categorie=suivis", wishlist: "/?categorie=mes-envies", taste: "/?categorie=pour-vous",
  news: "/?categorie=nouveautes", discounts: "/?categorie=remises", topRated: "/?categorie=mieux-notes", ending: "/?categorie=derniers-moments",
} as const;
const DIGEST_LABELS = {
  fr: { taste: "🎯 Pour vous", wishlist: "❤️ Liste de souhaits", follow: "⭐ Suivis",
    news: "🆕 Nouveautés", discounts: "🔥 Grosses remises", topRated: "🏆 Mieux notés", ending: "⏳ Derniers jours", colon: " : ", percent: " %" },
  en: { taste: "🎯 For you", wishlist: "❤️ Wishlist", follow: "⭐ Followed",
    news: "🆕 New", discounts: "🔥 Big discounts", topRated: "🏆 Top rated", ending: "⏳ Last days", colon: ": ", percent: "%" },
} as const;
const NAMED = 2;

type Kind = (typeof DIGEST_ORDER)[number] | SiteKind;

/** Deux jeux nommés, puis « +N » pour le reste de la rubrique (`total` : tous ses jeux, sinon ceux donnés). */
function line(locale: Locale, kind: Kind, games: DigestGame[], total = games.length): string {
  const labels = DIGEST_LABELS[locale === "fr" ? "fr" : "en"];
  const named = games.slice(0, NAMED).map((game) => `${game.name} −${game.discount}${labels.percent}`);
  const more = total > NAMED ? [`+${total - NAMED}`] : [];
  return `${labels[kind]}${labels.colon}${[...named, ...more].join(", ")}`;
}

/** Les groupes arrivent déjà sans doublon (un jeu une fois, dans son groupe le plus prioritaire). */
export function digestMessage(locale: Locale, groups: DigestGroups): string {
  const kinds = DIGEST_ORDER.filter((kind) => groups[kind].length > 0);
  const siteKinds = SITE_ORDER.filter((kind) => (groups.site?.[kind]?.games.length ?? 0) > 0);
  const lines = [
    ...kinds.map((kind) => line(locale, kind, groups[kind])),
    ...siteKinds.map((kind) => line(locale, kind, groups.site![kind]!.games, groups.site![kind]!.total)),
  ];
  const first: Kind = kinds[0] ?? siteKinds[0] ?? "taste";
  return JSON.stringify({ title: "Steam Promo Tracker", body: lines.join("\n"), url: DIGEST_URLS[first] });
}

const TEST_NOTES = {
  fr: "Exemple fictif : ceci est une notification de test.",
  en: "Fake example: this is a test notification.",
} as const;

/** Le bouton de test montre un résumé inventé, avec la mention qu'il est fictif. */
export function testMessage(locale: Locale): string {
  const sample = digestMessage(locale, {
    taste: [{ name: "Hades", discount: 50 }, { name: "Celeste", discount: 75 }],
    wishlist: [{ name: "Hollow Knight", discount: 40 }],
    follow: [{ name: "Portal 2", discount: 90 }],
    site: {
      news: { games: [{ name: "Pacific Drive", discount: 30 }, { name: "Dave the Diver", discount: 20 }], total: 20 },
      discounts: { games: [{ name: "Dishonored", discount: 90 }, { name: "Prey", discount: 85 }], total: 29 },
      ending: { games: [{ name: "Hades II", discount: 30 }], total: 1 },
    },
  });
  const message = JSON.parse(sample) as { title: string; body: string };
  return JSON.stringify({ title: message.title, body: `${message.body}\n${TEST_NOTES[locale === "fr" ? "fr" : "en"]}`, url: "/" });
}
