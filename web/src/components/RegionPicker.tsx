import type { Country, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { STORES } from "../stores.ts";
import { useMediaQuery } from "../useMediaQuery.ts";

/** Entre téléphone et grand écran : le drapeau de la langue et le signe de la devise, pour une barre qui prend très peu de place. */
const FLAGS: Record<Locale, string> = { fr: "🇫🇷", en: "🇬🇧" };

/** Pays (devise) et langue d'affichage : dans la barre du haut, pour le visiteur comme pour un compte. */
export function RegionPicker({ country, locale, countries, disabled = false, t, onCountry, onLocale }: {
  country: Country; locale: Locale; countries: readonly Country[]; disabled?: boolean; t: Translate;
  onCountry(next: Country): void; onLocale(next: Locale): void;
}) {
  const compact = useMediaQuery("(min-width: 700px) and (max-width: 1099px)");
  return (
    <>
      <label className="toolbar-sort">
        <span className="region-label">{t("settings.country")}</span>
        <select value={country} disabled={disabled} onChange={(event) => onCountry(event.target.value as Country)}>
          {countries.map((c) => <option key={c} value={c}>{compact ? STORES[c].symbol : storeLabel(c, locale, t)}</option>)}
        </select>
      </label>
      <label className="toolbar-sort">
        <span className="region-label">{t("settings.locale")}</span>
        <select value={locale} disabled={disabled} onChange={(event) => onLocale(event.target.value as Locale)}>
          <option value="fr" lang="fr">{compact ? FLAGS.fr : "Français"}</option>
          <option value="en" lang="en">{compact ? FLAGS.en : "English"}</option>
        </select>
      </label>
    </>
  );
}

/** Magasins dont le libellé est écrit à la main (FR/EN) ; les autres le tirent des données de langue du navigateur. */
const WRITTEN = ["FR", "US", "GB", "CA", "AU", "CH", "PL", "BR", "JP", "DE"] as const;
const isWritten = (country: Country): country is (typeof WRITTEN)[number] => (WRITTEN as readonly string[]).includes(country);

/** « Euro (France) », ou pour les autres magasins « Couronne norvégienne (Norvège) » selon la langue de l'interface. */
function storeLabel(country: Country, locale: Locale, t: Translate): string {
  if (isWritten(country)) return t(`settings.country.${country}`);
  try {
    const currency = new Intl.DisplayNames([locale], { type: "currency" }).of(STORES[country].currency);
    const place = new Intl.DisplayNames([locale], { type: "region" }).of(country);
    return currency && place ? `${currency} (${place})` : STORES[country].currency;
  } catch {
    return STORES[country].currency;
  }
}
