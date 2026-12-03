import { useEffect, useState } from "react";
import type { Profile, PushDevice, PushDevicesResponse, PushTestResult } from "../../../../server/src/api.ts";
import { formatDate } from "../../format.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

export function NotificationsSection(props: ViewProps) {
  const { deps, t, offline, profile, onProfile } = props;
  const { busy, feedback, run } = useServerAction(props);
  // undefined : pas encore su ; null : cet appareil n'est pas abonné.
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  // undefined : pas encore su.
  const [devices, setDevices] = useState<PushDevice[] | undefined>(undefined);
  const support = deps.push.support();

  useEffect(() => {
    let current = true;
    void deps.push.sync(deps.api).then((found) => { if (current) setEndpoint(found); });
    return () => { current = false; };
  }, [deps]);

  const reload = async (known: string | null | undefined) => {
    const query = known ? `?endpoint=${encodeURIComponent(known)}` : "";
    const result = await deps.api<PushDevicesResponse>("GET", `/api/push/devices${query}`);
    if (result.ok) setDevices(result.data.devices);
  };
  useEffect(() => { if (endpoint !== undefined && !offline) void reload(endpoint); }, [endpoint, offline]);

  const toggle = (device: PushDevice) => run(async () => {
    const result = await deps.api("PATCH", `/api/push/devices/${device.id}`, { enabled: !device.enabled });
    if (!result.ok) return result.error === "not_signed_in" ? result.error : { error: true, text: t("push.device.failed") };
    await reload(endpoint);
    return null;
  });

  const enable = () => run(async () => {
    // Aucune attente avant cet appel : la demande d'autorisation doit suivre l'appui.
    const result = await deps.push.enable(deps.api);
    if (result.ok) {
      deps.store.setPushChoice(null);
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
    deps.store.setPushChoice("off");
    setEndpoint(null);
    return { error: false, text: t("push.disabled") };
  });

  // Réglage enregistré par le serveur : les champs montrent le profil, l'ancienne valeur reste en cas d'échec.
  const save = (change: Partial<Pick<Profile, "notifyFollow" | "notifyWishlist" | "notifyTaste" | "notifyHour">>) =>
    run(async () => {
      const result = await deps.api<Profile>("PATCH", "/api/me", change);
      if (!result.ok) return result.error;
      onProfile(result.data);
      return { error: false, text: t("settings.saved") };
    });
  const subscribed = typeof endpoint === "string";
  const here = devices?.find((d) => d.current);
  const hereOff = subscribed && here?.enabled === false;
  const locked = busy || offline || !subscribed;
  const kinds = [
    ["notifyFollow", "alerts.follow"], ["notifyWishlist", "alerts.wishlist"], ["notifyTaste", "alerts.taste"],
  ] as const;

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
              <button type="button" className="button" disabled={busy || offline || hereOff} onClick={() => void test()}>
                {t("push.test")}
              </button>
              <button type="button" className="button button-quiet" disabled={busy || offline}
                onClick={() => void disable()}>{t("push.disable")}</button>
            </>
          )}
        </div>
      )}
      {hereOff && <p className="muted">{t("push.device.thisOff")}</p>}
      {devices && (
        <ul className="devices" aria-label={t("push.devices")}>
          {devices.length === 0 && <li className="muted">{t("push.devices.none")}</li>}
          {devices.map((d) => (
            <li key={d.id} className="device">
              <div>
                <strong>{d.name ?? t("push.device.unnamed")}</strong>
                {d.current && <> <span className="badge">{t("push.device.current")}</span></>}
                <br />
                <span>{t(d.enabled ? "push.device.on" : "push.device.off")}</span>
                <span className="muted"> · {t("push.device.since", { date: formatDate(d.createdAt, profile.locale) })}
                  {d.lastSeenAt && `, ${t("push.device.seen", { date: formatDate(d.lastSeenAt, profile.locale) })}`}</span>
              </div>
              <button type="button" className="button button-quiet" disabled={busy || offline} onClick={() => void toggle(d)}>
                {t(d.enabled ? "push.device.turnOff" : "push.device.turnOn")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {support === "denied" && <p className="muted">{t("push.device.blocked")}</p>}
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
