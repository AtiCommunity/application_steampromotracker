import { useSyncExternalStore } from "react";
import type { Installer } from "../../device/install.ts";
import type { Translate } from "../../i18n/index.ts";
import { Section } from "../Settings.tsx";

const NOTHING: Pick<Installer, "available" | "subscribe"> = { available: () => false, subscribe: () => () => {} };

export function InstallSection({ installer, t }: { installer: Installer | null; t: Translate }) {
  const source = installer ?? NOTHING;
  const available = useSyncExternalStore(source.subscribe, source.available);
  return (
    <Section title={t("settings.install")}>
      {available
        ? <button type="button" className="button" onClick={() => void installer!.prompt()}>{t("install.button")}</button>
        : <p>{t("install.manual")}</p>}
    </Section>
  );
}
