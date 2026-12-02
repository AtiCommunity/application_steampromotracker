import { useId, type ReactNode } from "react";
import { deleteOwnAccount } from "../session/session.ts";
import { AccountSettings, DeleteSection } from "./settings/Account.tsx";
import { HiddenSection } from "./settings/Marks.tsx";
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
    <div className="page">
      <h1>{t("nav.settings")}</h1>
      {offline && <p className="notice" role="status">{t("settings.offline")}</p>}
      <div className="settings">
        <AccountSettings {...props} />
        <KeySection {...props} />
        <NotificationsSection {...props} />
        <PreferencesSection {...props} />
        <HiddenSection {...props} />
        <InstallSection installer={deps.installer} t={t} />
        <DeleteSection {...props} onDelete={async () => {
          const result = await deleteOwnAccount(deps);
          if (typeof result === "string") return result;
          onSession(result);
          return null;
        }} />
      </div>
    </div>
  );
}
