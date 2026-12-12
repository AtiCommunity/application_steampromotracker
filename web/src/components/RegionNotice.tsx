import type { Country, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { storeLabel } from "./RegionPicker.tsx";

/** Prévient, sans bloquer, que le magasin choisi n'est pas celui que le compte semble avoir. */
export function RegionNotice({ country, detected, locale, disabled, t, onBack, onKeep }: {
  country: Country; detected: Country; locale: Locale; disabled: boolean; t: Translate; onBack(): void; onKeep(): void;
}) {
  const name = storeLabel(detected, locale, t);
  return (
    <div className="page page-banner">
      <div className="banner region-notice" role="status">
        <p>{t("region.mismatch", { store: storeLabel(country, locale, t), detected: name })}</p>
        <div className="region-notice-actions">
          <button type="button" className="button" disabled={disabled} onClick={onBack}>{t("region.back", { detected: name })}</button>
          <button type="button" className="button" onClick={onKeep}>{t("region.keep")}</button>
        </div>
      </div>
    </div>
  );
}
