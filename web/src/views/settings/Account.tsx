import { useEffect, useRef, useState } from "react";
import type { ClientError } from "../../api/client.ts";
import { Section } from "../Settings.tsx";
import type { ViewProps } from "../types.ts";
import { FeedbackLine } from "./FeedbackLine.tsx";
import { useServerAction } from "./useServerAction.ts";

function SignOutBlock({ t, onSignOut }: ViewProps & { onSignOut(): void }) {
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (asking) { opened.current = true; cancel.current?.focus(); }
    else if (opened.current) { opened.current = false; trigger.current?.focus(); }
  }, [asking]);

  // La déconnexion marche sans réseau : l'appareil est vidé d'abord.
  return asking ? (
    <div className="confirm">
      <p>{t("settings.signOutWarning")}</p>
      <div className="actions">
        <button ref={cancel} type="button" className="button button-quiet" onClick={() => setAsking(false)}>
          {t("action.cancel")}
        </button>
        <button type="button" className="button button-danger" onClick={onSignOut}>{t("settings.signOut")}</button>
      </div>
    </div>
  ) : (
    <button ref={trigger} type="button" className="button button-quiet" onClick={() => setAsking(true)}>
      {t("settings.signOut")}
    </button>
  );
}

export function AccountSettings(props: ViewProps & { onSignOut(): void }) {
  const { profile, t } = props;
  return (
    <Section title={t("settings.account")}>
      <dl className="identity">
        <dt>{t("settings.name")}</dt><dd>{profile.personaName ?? t("settings.noName")}</dd>
        <dt>{t("settings.steamid")}</dt><dd>{profile.steamid}</dd>
      </dl>
      <SignOutBlock {...props} />
    </Section>
  );
}

export function DeleteSection(props: ViewProps & { onDelete(): Promise<ClientError | null> }) {
  const { t, offline, onDelete } = props;
  const { busy, feedback, setFeedback, run } = useServerAction(props);
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) cancel.current?.focus(); }, [asking]);

  return (
    <Section title={t("settings.delete")}>
      {!asking && <p>{t("settings.deleteIntro")}</p>}
      {asking ? (
        <div className="confirm">
          <p>{t("settings.deleteWarning")}</p>
          <div className="actions">
            <button ref={cancel} type="button" className="button button-quiet" disabled={busy}
              onClick={() => { setAsking(false); setFeedback(null); }}>{t("action.cancel")}</button>
            <button type="button" className="button button-danger" disabled={busy || offline}
              onClick={() => void run(onDelete)}>{t("settings.deleteConfirm")}</button>
          </div>
        </div>
      ) : (
        <button type="button" className="button button-danger" disabled={offline} onClick={() => setAsking(true)}>
          {t("settings.delete")}
        </button>
      )}
      <FeedbackLine feedback={feedback} />
    </Section>
  );
}
