import { useEffect, useState } from "react";
import type { PushTestResult } from "../../../../server/src/api.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

export function NotificationsSection(props: ViewProps) {
  const { deps, t, offline } = props;
  const { busy, feedback, run } = useServerAction(props);
  // undefined : pas encore su ; null : cet appareil n'est pas abonné.
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  const support = deps.push.support();

  useEffect(() => {
    let current = true;
    void deps.push.sync(deps.api).then((found) => { if (current) setEndpoint(found); });
    return () => { current = false; };
  }, [deps]);

  const enable = () => run(async () => {
    // Aucune attente avant cet appel : la demande d'autorisation doit suivre l'appui.
    const result = await deps.push.enable(deps.api);
    if (result.ok) {
      setEndpoint(result.endpoint);
      return { error: false, text: t("push.enabled") };
    }
    if (result.reason === "unsupported_push_service") return result.reason;
    return { error: true, text: t(result.reason === "permission" ? "push.refused" : "push.enableFailed") };
  });

  const test = () => run(async () => {
    const result = await deps.api<PushTestResult>("POST", "/api/push/test", { endpoint });
    if (result.ok ? result.data.result === "gone" : result.error === "unknown_subscription") {
      await deps.push.forget();
      setEndpoint(null);
      return { error: true, text: t("push.gone") };
    }
    if (!result.ok) return result.error;
    return result.data.result === "sent"
      ? { error: false, text: t("push.sent") }
      : { error: true, text: t("push.failed") };
  });

  const disable = () => run(async () => {
    if (!(await deps.push.disable(deps.api))) return { error: true, text: t("push.disableFailed") };
    setEndpoint(null);
    return { error: false, text: t("push.disabled") };
  });

  return (
    <Section title={t("settings.notifications")}>
      <p className="muted">{t("push.later")}</p>
      {support !== "ok" && <p>{t(`push.${support}`)}</p>}
      {support === "ok" && endpoint !== undefined && (
        <div className="actions">
          {endpoint === null ? (
            <button type="button" className="button" disabled={busy || offline} onClick={() => void enable()}>
              {t("push.enable")}
            </button>
          ) : (
            <>
              <button type="button" className="button" disabled={busy || offline} onClick={() => void test()}>
                {t("push.test")}
              </button>
              <button type="button" className="button button-quiet" disabled={busy || offline}
                onClick={() => void disable()}>{t("push.disable")}</button>
            </>
          )}
        </div>
      )}
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
