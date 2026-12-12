import type { Country, Locale } from "../../server/src/api.ts";
import { intlTag } from "../../server/src/locales.ts";
import { STORES } from "./stores.ts";
import { translator } from "./i18n/index.ts";

/** Devise de chaque magasin proposé (voir `stores.ts`). */
export const CURRENCIES: Record<Country, string> = Object.fromEntries(
  Object.entries(STORES).map(([country, store]) => [country, store.currency])) as Record<Country, string>;

/** En français, le premier du mois s'écrit « 1er », ce qu'Intl ne fait pas. */
const written = (format: Intl.DateTimeFormat, date: Date, locale: Locale) => format.formatToParts(date)
  .map((part) => (locale === "fr" && part.type === "day" && part.value === "1" ? "1er" : part.value)).join("");

/** Une date sans heure : lue et écrite à minuit UTC, elle ne change pas de jour selon l'appareil. */
export function formatWeek(weekStart: string, locale: Locale): string {
  const date = written(new Intl.DateTimeFormat(intlTag(locale), { dateStyle: "long", timeZone: "UTC" }),
    new Date(`${weekStart}T00:00:00Z`), locale);
  return translator(locale)("week.title", { date });
}

/** « décembre 2026 » : le mois qui regroupe une semaine dans l'historique. */
export function formatMonth(weekStart: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlTag(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${weekStart}T00:00:00Z`));
}

export function formatDate(iso: string, locale: Locale): string {
  return written(new Intl.DateTimeFormat(intlTag(locale), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }),
    new Date(iso), locale);
}

export function formatPrice(cents: number, country: Country, locale: Locale): string {
  return new Intl.NumberFormat(intlTag(locale), { style: "currency", currency: CURRENCIES[country] }).format(cents / 100);
}

/** Le signe de la devise du pays (« € », « $ »). */
export function currencySymbol(country: Country, locale: Locale): string {
  return new Intl.NumberFormat(intlTag(locale), { style: "currency", currency: CURRENCIES[country] })
    .formatToParts(0).find((part) => part.type === "currency")?.value ?? CURRENCIES[country];
}

/** Un jour sans heure (« 2026-11-09 »), lu à minuit UTC pour ne pas changer de jour selon l'appareil. */
export function formatDay(day: string, locale: Locale): string {
  return written(new Intl.DateTimeFormat(intlTag(locale), { dateStyle: "long", timeZone: "UTC" }), new Date(`${day}T00:00:00Z`), locale);
}

/** Un jour sans heure en abrégé (« 9 nov. »), pour l'axe des dates d'un graphique. */
export function formatShortDay(day: string, locale: Locale): string {
  return written(new Intl.DateTimeFormat(intlTag(locale), { day: "numeric", month: "short", timeZone: "UTC" }), new Date(`${day}T00:00:00Z`), locale);
}
