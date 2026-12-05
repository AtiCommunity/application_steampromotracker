import type { Country, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** Pays (devise) et langue d'affichage : dans la barre du haut, pour le visiteur comme pour un compte. */
export function RegionPicker({ country, locale, countries, disabled = false, t, onCountry, onLocale }: {
  country: Country; locale: Locale; countries: readonly Country[]; disabled?: boolean; t: Translate;
  onCountry(next: Country): void; onLocale(next: Locale): void;
}) {
  return (
    <>
      <label className="toolbar-sort">
        <span className="sr-only">{t("settings.country")}</span>
        <select value={country} disabled={disabled} onChange={(event) => onCountry(event.target.value as Country)}>
          {countries.map((c) => <option key={c} value={c}>{t(`settings.country.${c}`)}</option>)}
        </select>
      </label>
      <label className="toolbar-sort">
        <span className="sr-only">{t("settings.locale")}</span>
        <select value={locale} disabled={disabled} onChange={(event) => onLocale(event.target.value as Locale)}>
          <option value="fr" lang="fr">Français</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
    </>
  );
}
