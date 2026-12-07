import type { Locale } from "../api.ts";

export interface DigestGame {
  name: string;
  discount: number;
}

export interface DigestGroups {
  taste: DigestGame[];
  wishlist: DigestGame[];
  follow: DigestGame[];
}

/** Ordre du résumé : les goûts d'abord, puis la liste de souhaits, puis les suivis. */
export const DIGEST_ORDER = ["taste", "wishlist", "follow"] as const;

const DIGEST_URLS = { follow: "/?categorie=suivis", wishlist: "/?categorie=mes-envies", taste: "/?categorie=pour-vous" } as const;
const DIGEST_LABELS = {
  fr: { taste: "🎯 Pour vous", wishlist: "❤️ Liste de souhaits", follow: "⭐ Suivis", colon: " : ", percent: " %" },
  en: { taste: "🎯 For you", wishlist: "❤️ Wishlist", follow: "⭐ Followed", colon: ": ", percent: "%" },
} as const;
const NAMED = 2;

function line(locale: Locale, kind: (typeof DIGEST_ORDER)[number], games: DigestGame[]): string {
  const labels = DIGEST_LABELS[locale];
  const named = games.slice(0, NAMED).map((game) => `${game.name} −${game.discount}${labels.percent}`);
  const more = games.length > NAMED ? [`+${games.length - NAMED}`] : [];
  return `${labels[kind]}${labels.colon}${[...named, ...more].join(", ")}`;
}

/** Les groupes arrivent déjà sans doublon (un jeu une fois, dans son groupe le plus prioritaire). */
export function digestMessage(locale: Locale, groups: DigestGroups): string {
  const kinds = DIGEST_ORDER.filter((kind) => groups[kind].length > 0);
  const body = kinds.map((kind) => line(locale, kind, groups[kind])).join("\n");
  return JSON.stringify({ title: "Steam Promo Tracker", body, url: DIGEST_URLS[kinds[0] ?? "taste"] });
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
  });
  const message = JSON.parse(sample) as { title: string; body: string };
  return JSON.stringify({ title: message.title, body: `${message.body}\n${TEST_NOTES[locale]}`, url: "/" });
}
