import type { Country, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { useMediaQuery } from "../useMediaQuery.ts";

/** Entre téléphone et grand écran : le drapeau de la langue et le signe de la devise, pour une barre qui prend très peu de place. */
const FLAGS: Record<Locale, string> = { fr: "🇫🇷", en: "🇬🇧" };
const SYMBOLS: Record<Country, string> = { FR: "€", US: "$", GB: "£", CA: "C$", AU: "A$", CH: "CHF", PL: "zł", BR: "R$", JP: "¥" };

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
          {countries.map((c) => <option key={c} value={c}>{compact ? SYMBOLS[c] : t(`settings.country.${c}`)}</option>)}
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
