import type { Country, Profile } from "../../../../server/src/api.ts";
import { CURRENCIES } from "../../format.ts";
import { translator } from "../../i18n/index.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

type Preference = Partial<Pick<Profile, "locale" | "country" | "hideAdult">>;

export function PreferencesSection(props: ViewProps) {
  const { deps, profile, t, offline, onProfile } = props;
  const { busy, feedback, setFeedback, run } = useServerAction(props);

  // Les champs montrent la valeur du profil : en cas d'échec, l'ancienne reste.
  const save = (change: Preference) => run(async () => {
    const result = await deps.api<Profile>("PATCH", "/api/me", change);
    if (!result.ok) return result.error;
    onProfile(result.data);
    return { error: false, text: translator(result.data.locale)("settings.saved") };
  });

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
          {(Object.keys(CURRENCIES) as Country[]).map((country) => (
            <option key={country} value={country}>{t(`settings.country.${country}`)}</option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={profile.hideAdult} disabled={busy || offline}
          onChange={(e) => void save({ hideAdult: e.target.checked })} />
        <span>{t("settings.hideAdult")}</span>
      </label>
      <p className="muted">{t("settings.hideAdultHelp")}</p>
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
