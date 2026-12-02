import { useEffect, useState } from "react";
import type { Mark, MarksResponse } from "../../../../server/src/api.ts";
import type { ClientError } from "../../api/client.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

/** Les jeux masqués du compte, chacun avec « Réafficher ». */
export function HiddenSection(props: ViewProps) {
  const { deps, t, offline, onExpired } = props;
  const [hidden, setHidden] = useState<Mark[] | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const { busy, feedback, run } = useServerAction(props);

  useEffect(() => {
    if (offline) return;
    let current = true;
    void deps.api<MarksResponse>("GET", "/api/marks").then((result) => {
      if (!current) return;
      if (result.ok) { setHidden(result.data.hide); setError(null); }
      else if (result.error === "not_signed_in") onExpired();
      else setError(result.error);
    });
    return () => { current = false; };
  }, [deps, offline, onExpired]);

  const unhide = (mark: Mark) => run(async () => {
    const result = await deps.api("DELETE", `/api/games/${mark.appid}/mark`);
    if (!result.ok) return result.error;
    setHidden((all) => all?.filter((m) => m.appid !== mark.appid) ?? null);
    return null;
  });

  return (
    <Section title={t("settings.hidden")}>
      <p className="muted">{t("settings.hiddenIntro")}</p>
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {hidden?.length === 0 && <p>{t("settings.hiddenNone")}</p>}
      {hidden && hidden.length > 0 && (
        <ul className="hidden-games">
          {hidden.map((mark) => (
            <li key={mark.appid}>
              <span>{mark.name}</span>
              <button type="button" className="button button-quiet" disabled={busy || offline}
                title={offline ? t("error.offline") : undefined}
                aria-label={t("settings.unhideNamed", { name: mark.name })} onClick={() => void unhide(mark)}>
                {t("settings.unhide")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
