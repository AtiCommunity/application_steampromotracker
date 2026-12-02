import { useState, type FormEvent } from "react";
import type { Profile } from "../../../../server/src/api.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

export function KeySection(props: ViewProps) {
  const { deps, profile, t, offline, onProfile } = props;
  const { busy, feedback, run } = useServerAction(props);
  // La clé ne vit que dans ce champ, le temps de l'envoi : ni stockage, ni journal.
  const [key, setKey] = useState("");

  const change = (method: "PUT" | "DELETE", done: "settings.keySaved" | "settings.keyRemoved") => run(async () => {
    const result = await deps.api<Profile>(method, "/api/me/steam-key", method === "PUT" ? { key } : undefined);
    if (!result.ok) return result.error;
    setKey("");
    onProfile(result.data);
    return { error: false, text: t(done) };
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (key.trim() && !offline && !busy) void change("PUT", "settings.keySaved");
  }

  return (
    <Section title={t("settings.key")}>
      <p>{t("settings.keyIntro")}</p>
      <p className="muted">{profile.hasPersonalKey ? t("settings.keyPresent") : t("settings.keyAbsent")}</p>
      {profile.personalKeyInvalid && <p className="notice notice-error">{t("week.keyInvalid")}</p>}
      <form onSubmit={submit} className="field">
        <label htmlFor="steam-key">{t("settings.keyField")}</label>
        <input id="steam-key" type="password" autoComplete="off" spellCheck={false} autoCapitalize="off" maxLength={100}
          value={key} onChange={(e) => setKey(e.target.value)} />
        <div className="actions">
          <button type="submit" className="button" disabled={busy || offline}>{t("settings.keySave")}</button>
          {profile.hasPersonalKey && (
            <button type="button" className="button button-quiet" disabled={busy || offline}
              onClick={() => void change("DELETE", "settings.keyRemoved")}>{t("settings.keyRemove")}</button>
          )}
        </div>
      </form>
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
