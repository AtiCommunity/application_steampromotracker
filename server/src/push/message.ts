import type { Locale } from "../api.ts";

export const TEST_MESSAGE = JSON.stringify({
  title: "Steam Promo Tracker",
  body: "Notification de test : les alertes arrivent sur cet appareil.",
  url: "/",
});

export interface DigestGroups {
  follow: string[];
  wishlist: string[];
  taste: string[];
}

const DIGEST_URLS = { follow: "/?categorie=suivis", wishlist: "/?categorie=mes-envies", taste: "/?categorie=pour-vous" } as const;
const DIGEST_LABELS = { fr: "en promo", en: "on sale" } as const;

/** Les groupes arrivent déjà sans doublon (un jeu une fois, dans son groupe le plus prioritaire). */
export function digestMessage(locale: Locale, groups: DigestGroups): string {
  const names = [...groups.follow, ...groups.wishlist, ...groups.taste];
  const kind = (["follow", "wishlist", "taste"] as const).find((k) => groups[k].length > 0) ?? "taste";
  const more = names.length > 3 ? ` +${names.length - 3}` : "";
  const body = `${names.slice(0, 3).join(", ")}${more} ${DIGEST_LABELS[locale]}`;
  return JSON.stringify({ title: "Steam Promo Tracker", body, url: DIGEST_URLS[kind] });
}
