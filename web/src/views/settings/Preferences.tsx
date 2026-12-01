import { useEffect, useState, type FormEvent } from "react";
import type { Profile } from "../../../../server/src/api.ts";
import { translator } from "../../i18n/index.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

type Preference = Partial<Pick<Profile, "locale" | "country" | "minDiscount">>;

export function PreferencesSection(props: ViewProps) {
  const { deps, profile, t, offline, onProfile } = props;
  const { busy, feedback, setFeedback, run } = useServerAction(props);
  const [discount, setDiscount] = useState(String(profile.minDiscount));
  useEffect(() => setDiscount(String(profile.minDiscount)), [profile.minDiscount]);

  // Les listes ne montrent que la valeur du profil : en cas d'échec, l'ancienne reste.
  const save = (change: Preference) => run(async () => {
    const result = await deps.api<Profile>("PATCH", "/api/me", change);
    if (!result.ok) {
      setDiscount(String(profile.minDiscount));
      return result.error;
    }
    onProfile(result.data);
    return { error: false, text: translator(result.data.locale)("settings.saved") };
  });

  function submitDiscount(event: FormEvent) {
    event.preventDefault();
    if (offline || busy) return;
    const value = Number(discount);
    if (!Number.isInteger(value) || value < 50 || value > 100) {
      return setFeedback({ error: true, text: t("settings.discountInvalid") });
    }
    void save({ minDiscount: value });
  }

  return (
    <Section title={t("settings.preferences")}>
      <p className="muted">{t("settings.preferencesIntro")}</p>
      <label className="field">
        <span>{t("settings.locale")}</span>
        <select value={profile.locale} disabled={busy || offline}
          onChange={(e) => void save({ locale: e.target.value as Profile["locale"] })}>
          <option value="fr" lang="fr">Français</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
      <label className="field">
        <span>{t("settings.country")}</span>
        <select value={profile.country} disabled={busy || offline}
          onChange={(e) => void save({ country: e.target.value as Profile["country"] })}>
          <option value="FR">{t("settings.country.FR")}</option>
          <option value="US">{t("settings.country.US")}</option>
        </select>
      </label>
      <form className="field" onSubmit={submitDiscount} noValidate>
        <label htmlFor="min-discount">{t("settings.discount")}</label>
        <div className="actions">
          <input id="min-discount" type="number" inputMode="numeric" min={50} max={100} step={1} value={discount}
            onChange={(e) => setDiscount(e.target.value)} />
          <button type="submit" className="button button-quiet" disabled={busy || offline}>
            {t("settings.discountSave")}
          </button>
        </div>
      </form>
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
