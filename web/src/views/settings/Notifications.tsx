import { useEffect, useState } from "react";
import type { Profile, PushTestResult } from "../../../../server/src/api.ts";
import { NotificationHelp } from "../../components/NotificationHelp.tsx";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

export function NotificationsSection(props: ViewProps) {
  const { deps, t, offline, profile, onProfile } = props;
  const { busy, feedback, run } = useServerAction(props);
  // undefined : pas encore su ; null : cet appareil n'est pas abonné.
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  const [help, setHelp] = useState(false);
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

  // Réglage enregistré par le serveur : les champs montrent le profil, l'ancienne valeur reste en cas d'échec.
  const save = (change: Partial<Pick<Profile, "notifyFollow" | "notifyWishlist" | "notifyTaste" | "notifySite" | "notifyHour">>) =>
    run(async () => {
      const result = await deps.api<Profile>("PATCH", "/api/me", change);
      if (!result.ok) return result.error;
      onProfile(result.data);
      return { error: false, text: t("settings.saved") };
    });
  const subscribed = typeof endpoint === "string";
  const locked = busy || offline || !subscribed;
  const kinds = [
    ["notifyFollow", "alerts.follow"], ["notifyWishlist", "alerts.wishlist"], ["notifyTaste", "alerts.taste"], ["notifySite", "alerts.site"],
  ] as const;

  return (
    <Section title={t("settings.notifications")}>
      <p className="muted">{t("push.later")}</p>
      {support !== "ok" && <p>{t(`push.${support}`)}</p>}
      <div className="actions">
        {support === "ok" && endpoint !== undefined && (endpoint === null ? (
          <button type="button" className="button" disabled={busy || offline} onClick={() => setHelp(true)}>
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
        ))}
        <button type="button" className="button button-quiet" onClick={() => setHelp(true)}>{t("push.help")}</button>
      </div>
      {help && (
        <NotificationHelp t={t} info={deps.push.platform()} busy={busy}
          canEnable={support === "ok" && endpoint === null && !offline}
          onEnable={() => { setHelp(false); void enable(); }} onClose={() => setHelp(false)} />
      )}
      <fieldset className="alerts" disabled={locked}>
        <legend>{t("alerts.legend")}</legend>
        {!subscribed && <p className="muted">{t("alerts.needDevice")}</p>}
        {kinds.map(([key, label]) => (
          <label key={key} className="check">
            <input type="checkbox" checked={profile[key]} onChange={(e) => void save({ [key]: e.target.checked })} />
            <span>{t(label)}</span>
          </label>
        ))}
        <label className="field">
          <span>{t("alerts.hour")}</span>
          <select value={profile.notifyHour} onChange={(e) => void save({ notifyHour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{t("alerts.hourOption", { hour: h })}</option>)}
          </select>
        </label>
      </fieldset>
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
