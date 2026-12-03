import { useEffect, useRef } from "react";
import type { PlatformInfo } from "../device/platform.ts";
import type { Translate } from "../i18n/index.ts";

/**
 * Explique, selon l'appareil, ce qu'il faut pour recevoir les notifications. Le navigateur n'autorise une
 * activation qu'après un appui : « Activer maintenant » en est un, et c'est lui qui part en premier vers le navigateur.
 */
export function NotificationHelp({ t, info, canEnable, busy, onEnable, onClose }: {
  t: Translate;
  info: PlatformInfo;
  /** L'activation est possible ici : le bouton est proposé. */
  canEnable: boolean;
  busy: boolean;
  onEnable(): void;
  onClose(): void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  const needsInstall = info.platform === "ios" && !info.installed;
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="notification-help-title">
        <h2 id="notification-help-title">{t("push.help.title")}</h2>
        {needsInstall ? (
          <>
            <p>{t("push.help.iosInstall")}</p>
            <ol>
              <li>{t("push.help.ios1")}</li>
              <li>{t("push.help.ios2")}</li>
              <li>{t("push.help.ios3")}</li>
            </ol>
          </>
        ) : (
          <>
            {info.platform === "android" && <p>{t("push.help.android")}</p>}
            {info.platform === "desktop" && <p>{t("push.help.desktop")}</p>}
            {info.platform === "desktop" && !info.installed && <p>{t("push.help.desktopInstall")}</p>}
            {canEnable && <p>{t("push.help.confirm")}</p>}
          </>
        )}
        <p className="muted">{t("push.help.common")}</p>
        <div className="actions">
          {canEnable && !needsInstall && (
            <button ref={first} type="button" className="button" disabled={busy} onClick={onEnable}>{t("push.help.go")}</button>
          )}
          <button ref={canEnable && !needsInstall ? undefined : first} type="button" className="button button-quiet" onClick={onClose}>
            {t("action.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
