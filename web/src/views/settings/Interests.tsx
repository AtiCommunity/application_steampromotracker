import { useEffect, useState } from "react";
import type { InterestsResponse, InterestTag } from "../../../../server/src/api.ts";
import type { ClientError } from "../../api/client.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

/** « Pour vous » : les étiquettes que le site a devinées de vos envies du moment, à épingler ou à retirer. */
export function InterestsSection(props: ViewProps) {
  const { deps, t, offline, onExpired } = props;
  const [interests, setInterests] = useState<InterestsResponse | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const { busy, feedback, run } = useServerAction(props);

  useEffect(() => {
    if (offline) return;
    let current = true;
    void deps.api<InterestsResponse>("GET", "/api/me/interests").then((result) => {
      if (!current) return;
      if (result.ok) { setInterests(result.data); setError(null); }
      else if (result.error === "not_signed_in") onExpired();
      else setError(result.error);
    });
    return () => { current = false; };
  }, [deps, offline, onExpired]);

  const choose = (tag: InterestTag, choice: "pin" | "drop" | null) => run(async () => {
    const result = choice
      ? await deps.api<InterestsResponse>("PUT", `/api/me/interests/${tag.tagId}`, { choice })
      : await deps.api<InterestsResponse>("DELETE", `/api/me/interests/${tag.tagId}`);
    if (!result.ok) return result.error;
    setInterests(result.data);
    return null;
  });

  const button = (tag: InterestTag, label: string, choice: "pin" | "drop" | null) => (
    <button type="button" className="button button-quiet" disabled={busy || offline}
      title={offline ? t("error.offline") : undefined}
      aria-label={t(`settings.interests.${choice ?? "restore"}Named`, { name: tag.name })}
      onClick={() => void choose(tag, choice)}>{label}</button>
  );

  const row = (tag: InterestTag, actions: React.ReactNode) => (
    <li key={tag.tagId}><span>{tag.name}</span><span className="interest-actions">{actions}</span></li>
  );

  return (
    <Section title={t("settings.interests")}>
      <p className="muted">{t("settings.interestsIntro")}</p>
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {interests?.pinned.length === 0 && interests.detected.length === 0 && <p>{t("settings.interestsNone")}</p>}
      {interests && interests.pinned.length > 0 && (
        <>
          <h4>{t("settings.interestsPinned")}</h4>
          <ul className="hidden-games">
            {interests.pinned.map((tag) => row(tag, <>
              {button(tag, t("settings.interests.unpin"), null)}
              {button(tag, t("settings.interests.drop"), "drop")}</>))}
          </ul>
        </>
      )}
      {interests && interests.detected.length > 0 && (
        <>
          <h4>{t("settings.interestsDetected")}</h4>
          <ul className="hidden-games">
            {interests.detected.map((tag) => row(tag, <>
              {button(tag, t("settings.interests.pin"), "pin")}
              {button(tag, t("settings.interests.drop"), "drop")}</>))}
          </ul>
        </>
      )}
      {interests && interests.dropped.length > 0 && (
        <>
          <h4>{t("settings.interestsDropped")}</h4>
          <ul className="hidden-games">
            {interests.dropped.map((tag) => row(tag, button(tag, t("settings.interests.restore"), null)))}
          </ul>
        </>
      )}
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
