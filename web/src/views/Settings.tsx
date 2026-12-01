import { useId, type ReactNode } from "react";
import { deleteOwnAccount, signOut } from "../session/session.ts";
import { AccountSettings, DeleteSection } from "./settings/Account.tsx";
import { InstallSection } from "./settings/Install.tsx";
import { KeySection } from "./settings/Key.tsx";
import { NotificationsSection } from "./settings/Notifications.tsx";
import { PreferencesSection } from "./settings/Preferences.tsx";
import type { ViewProps } from "./types.ts";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="panel settings-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export function Settings(props: ViewProps) {
  const { deps, t, offline, onSession } = props;
  return (
    <>
      <h1>{t("nav.settings")}</h1>
      {offline && <p className="notice" role="status">{t("settings.offline")}</p>}
      <div className="settings">
        <AccountSettings {...props} onSignOut={async () => onSession(await signOut(deps, onSession))} />
        <KeySection {...props} />
        <NotificationsSection {...props} />
        <PreferencesSection {...props} />
        <InstallSection installer={deps.installer} t={t} />
        <DeleteSection {...props} onDelete={async () => {
          const result = await deleteOwnAccount(deps);
          if (typeof result === "string") return result;
          onSession(result);
          return null;
        }} />
      </div>
      <p className="muted settings-notice">{t("app.unaffiliated")}</p>
    </>
  );
}
