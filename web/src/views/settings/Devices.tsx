import { useEffect, useRef, useState } from "react";
import type { PushDevice, PushDevicesResponse } from "../../../../server/src/api.ts";
import { formatDate } from "../../format.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

const STATE = { on: "devices.on", off: "devices.off", none: "devices.noneState" } as const;

/** Les appareils connectés : une session ouverte par ligne, avec l'état de ses notifications. */
export function DevicesSection(props: ViewProps) {
  const { deps, t, offline, profile } = props;
  const { busy, feedback, run } = useServerAction(props);
  const [devices, setDevices] = useState<PushDevice[] | undefined>(undefined);
  const [asking, setAsking] = useState<number | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking !== null) cancel.current?.focus(); }, [asking]);

  const reload = async () => {
    const result = await deps.api<PushDevicesResponse>("GET", "/api/sessions");
    if (result.ok) setDevices(result.data.devices);
  };
  useEffect(() => { if (!offline) void reload(); }, [offline]);

  const toggle = (device: PushDevice) => run(async () => {
    const result = await deps.api("PATCH", `/api/sessions/${device.id}`, { enabled: device.notifications !== "on" });
    if (!result.ok) return result.error === "not_signed_in" ? result.error : { error: true, text: t("devices.failed") };
    await reload();
    return null;
  });

  const signOut = (device: PushDevice) => run(async () => {
    setAsking(null);
    const result = await deps.api("DELETE", `/api/sessions/${device.id}`);
    if (!result.ok) return result.error === "not_signed_in" ? result.error : { error: true, text: t("devices.failed") };
    await reload();
    return { error: false, text: t("devices.signedOut") };
  });

  return (
    <Section title={t("settings.devices")}>
      <p className="muted">{t("devices.intro")}</p>
      {devices && (
        <ul className="devices">
          {devices.length === 0 && <li className="muted">{t("devices.none")}</li>}
          {devices.map((d) => {
            const name = d.name ?? t("devices.unnamed");
            return (
              <li key={d.id} className="device">
                <div>
                  <strong>{name}</strong>
                  {d.current && <> <span className="badge">{t("devices.current")}</span></>}
                  <br />
                  <span>{t(STATE[d.notifications])}</span>
                  <span className="muted"> · {t("devices.since", { date: formatDate(d.createdAt, profile.locale) })}
                    {d.lastSeenAt && `, ${t("devices.seen", { date: formatDate(d.lastSeenAt, profile.locale) })}`}</span>
                </div>
                {asking === d.id ? (
                  <div className="confirm">
                    <p>{t("devices.signOutAsk", { name })}</p>
                    <div className="actions">
                      <button ref={cancel} type="button" className="button button-quiet" onClick={() => setAsking(null)}>{t("action.cancel")}</button>
                      <button type="button" className="button button-danger" disabled={busy || offline} onClick={() => void signOut(d)}>
                        {t("devices.signOut")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="actions">
                    {d.notifications !== "none" && (
                      <button type="button" className="button button-quiet" disabled={busy || offline} onClick={() => void toggle(d)}>
                        {t(d.notifications === "on" ? "devices.turnOff" : "devices.turnOn")}
                      </button>
                    )}
                    {!d.current && (
                      <button type="button" className="button button-quiet" disabled={busy || offline} onClick={() => setAsking(d.id)}>
                        {t("devices.signOut")}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
