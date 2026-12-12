/** Aperçu des liens partagés : les robots (Discord…) lisent des balises dans le HTML brut, sans exécuter le JavaScript. */
import type pg from "pg";
import type { Country, Locale } from "./api.ts";
import { intlTag, isLocale } from "./locales.ts";

const COUNTRIES: readonly Country[] = ["FR", "US", "GB", "CA", "AU", "CH", "PL", "BR", "JP"];
const CURRENCIES: Record<Country, string> = {
  FR: "EUR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", CH: "CHF", PL: "PLN", BR: "BRL", JP: "JPY",
};
const THEME = "#18212d";
const SITE = "Steam Promo Tracker";

export interface SharedGame {
  name: string;
  discountPct: number;
  finalCents: number;
  originalCents: number;
  endsAt: Date | null;
  /** La promotion est finie (relevé clos ou date de fin passée). */
  ended: boolean;
  imageUrl: string | null;
}

export interface Share { appid: number; country: Country; locale: Locale }

/** Les paramètres d'un lien partagé ; `null` si l'adresse ne désigne pas de jeu. Pays ou langue inconnus : France, français. */
export function parseShare(query: Record<string, unknown>): Share | null {
  const raw = query["jeu"];
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw) || Number(raw) <= 0) return null;
  const country = COUNTRIES.find((c) => c === query["pays"]) ?? "FR";
  const locale: Locale = isLocale(query["langue"]) ? query["langue"] : "fr";
  return { appid: Number(raw), country, locale };
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function previewTitle(game: SharedGame, locale: Locale): string {
  if (game.ended) return game.name;
  return locale === "fr" ? `${game.name} : -${game.discountPct} %` : `${game.name}: -${game.discountPct}%`;
}

function describe(game: SharedGame, locale: Locale, country: Country): string {
  if (game.ended) return locale === "fr" ? "Promotion terminée" : "Sale ended";
  const money = new Intl.NumberFormat(intlTag(locale), { style: "currency", currency: CURRENCIES[country] });
  const price = locale === "fr"
    ? `${money.format(game.finalCents / 100)} au lieu de ${money.format(game.originalCents / 100)}`
    : `${money.format(game.finalCents / 100)} instead of ${money.format(game.originalCents / 100)}`;
  if (!game.endsAt) return price;
  const date = new Intl.DateTimeFormat(intlTag(locale), {
    day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris",
  }).format(game.endsAt);
  return locale === "fr" ? `${price} · jusqu'au ${date} (heure de Paris)` : `${price} · until ${date} (Paris time)`;
}

/** Les balises à placer dans `<head>`. Tout texte venu de la base est échappé ; l'image n'est gardée qu'en https. */
export function previewTags(game: SharedGame, locale: Locale, base: URL, path: string, country: Country): string {
  const title = escape(previewTitle(game, locale));
  const description = escape(describe(game, locale, country));
  const lines = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${escape(new URL(path, base).href)}">`,
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="theme-color" content="${THEME}">`,
  ];
  if (game.imageUrl?.startsWith("https://")) {
    lines.push(`<meta property="og:image" content="${escape(game.imageUrl)}">`,
      `<meta name="twitter:image" content="${escape(game.imageUrl)}">`,
      `<meta name="twitter:card" content="summary_large_image">`);
  } else lines.push(`<meta name="twitter:card" content="summary">`);
  return lines.join("\n  ");
}

/** Ajoute les balises à la fin de `<head>` ; le `theme-color` de la coquille est retiré (la valeur est la même, un seul suffit). */
export function injectPreview(html: string, tags: string, title: string): string {
  return html
    .replace(/<meta name="theme-color"[^>]*>\s*/, "")
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`)
    .replace("</head>", `  ${tags}\n</head>`);
}

/** Le jeu du lien, lu dans le catalogue partagé du pays : la semaine du lien si elle le contient, sinon la plus récente. */
export async function findSharedGame(pool: Pick<pg.Pool, "query">, share: Share, week: string | null, now: Date): Promise<SharedGame | null> {
  const { rows } = await pool.query(
    `SELECT g.name, g.discount_pct, g.final_cents, g.original_cents, g.ends_at, g.ended_at, i.image_url
     FROM catalog_games g JOIN game_infos i ON i.appid = g.appid
     WHERE g.country = $1 AND g.appid = $2
     ORDER BY (g.week_start = $3::date) DESC NULLS LAST, g.week_start DESC LIMIT 1`,
    [share.country, share.appid, week]);
  const row = rows[0];
  if (!row) return null;
  const endsAt = row["ends_at"] as Date | null;
  return {
    name: row["name"] as string, discountPct: row["discount_pct"] as number, finalCents: row["final_cents"] as number,
    originalCents: row["original_cents"] as number, endsAt,
    ended: row["ended_at"] !== null || (endsAt !== null && endsAt.getTime() <= now.getTime()),
    imageUrl: row["image_url"] as string | null,
  };
}
