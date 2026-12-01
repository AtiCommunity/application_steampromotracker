import type { Translate } from "../i18n/index.ts";

/** Le logo et le nom. L'image est décorative : le nom, écrit à côté, suffit à la nommer. */
export function Brand({ t }: { t: Translate }) {
  return (
    <>
      <img className="brand-mark" src="/icon.svg" alt="" width="36" height="36" />
      <span className="brand-name">{t("app.name")}</span>
    </>
  );
}
