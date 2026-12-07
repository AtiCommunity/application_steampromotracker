import { useId, type ReactNode } from "react";
import { deleteOwnAccount } from "../session/session.ts";
import { AccountSettings, DeleteSection } from "./settings/Account.tsx";
import { DevicesSection } from "./settings/Devices.tsx";
import { InterestsSection } from "./settings/Interests.tsx";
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
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

function Group({ title, danger, children }: { title: string; danger?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section className={danger ? "settings-group settings-danger" : "settings-group"} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export function Settings(props: ViewProps & { onSignOut(): void }) {
  const { deps, t, onSession, onSignOut, offline } = props;
  return (
    <div className="page">
      <h1>{t("nav.settings")}</h1>
      {offline && <p className="notice" role="status">{t("settings.offline")}</p>}
      <div className="settings">
        <Group title={t("settings.group.account")}>
          <AccountSettings {...props} onSignOut={onSignOut} />
        </Group>
        <Group title={t("settings.group.display")}>
          <PreferencesSection {...props} />
        </Group>
        <Group title={t("settings.group.interests")}>
          <InterestsSection {...props} />
        </Group>
        <Group title={t("settings.group.notifications")}>
          <NotificationsSection {...props} />
        </Group>
        <Group title={t("settings.group.devices")}>
          <DevicesSection {...props} />
        </Group>
        <Group title={t("settings.group.hidden")}>
          <HiddenSection {...props} />
        </Group>
        <Group title={t("settings.group.misc")}>
          <KeySection {...props} />
          <InstallSection installer={deps.installer} t={t} />
        </Group>
        <Group title={t("settings.danger")} danger>
          <DeleteSection {...props} onDelete={async () => {
            const result = await deleteOwnAccount(deps);
            if (typeof result === "string") return result;
            onSession(result);
            return null;
          }} />
        </Group>
      </div>
    </div>
  );
}
