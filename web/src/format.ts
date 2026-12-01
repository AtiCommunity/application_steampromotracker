import type { Country, Locale } from "../../server/src/api.ts";
import { translator } from "./i18n/index.ts";

const TAGS: Record<Locale, string> = { fr: "fr-FR", en: "en-US" };
const CURRENCIES: Record<Country, string> = { FR: "EUR", US: "USD" };

/** Une date sans heure : lue et écrite à minuit UTC, elle ne change pas de jour selon l'appareil. */
export function formatWeek(weekStart: string, locale: Locale): string {
  const date = new Intl.DateTimeFormat(TAGS[locale], { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${weekStart}T00:00:00Z`));
  return translator(locale)("week.title", { date });
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(TAGS[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    .format(new Date(iso));
}

export function formatPrice(cents: number, country: Country, locale: Locale): string {
  return new Intl.NumberFormat(TAGS[locale], { style: "currency", currency: CURRENCIES[country] }).format(cents / 100);
}
