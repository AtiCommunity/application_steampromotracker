import { useEffect, useState } from "react";
import type { AppDeps } from "../App.tsx";
import type { Translate } from "../i18n/index.ts";

/**
 * Propose l'activation des notifications à la connexion. Le navigateur exige un geste de la personne :
 * la demande d'autorisation part de l'appui sur « Activer ». Si l'autorisation est déjà accordée,
 * l'appareil est réabonné sans rien demander, sauf si la personne l'a désactivé ici.
 */
export function NotificationPrompt({ deps, t, offline, hidden }: { deps: AppDeps; t: Translate; offline: boolean; hidden: boolean }) {
  const { push, store, api } = deps;
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (offline || push.support() !== "ok") return;
    const choice = store.pushChoice();
    if (push.permission() === "granted") {
      if (choice !== "off") void push.restore(api);
    } else if (push.permission() === "default" && choice === null) {
      setVisible(true);
    }
  }, [offline, push, store, api]);

  // Dans les Paramètres, les mêmes commandes sont déjà sous les yeux.
  if (!visible || offline || hidden) return null;

  const enable = async () => {
    setBusy(true);
    setFailed(false);
    // Aucune attente avant cet appel : la demande d'autorisation doit suivre l'appui.
    const result = await push.enable(api);
    setBusy(false);
    if (result.ok) {
      store.setPushChoice(null);
      setVisible(false);
    } else if (result.reason === "permission") {
      setVisible(false);
    } else {
      setFailed(true);
    }
  };
  const later = () => { store.setPushChoice("later"); setVisible(false); };

  return (
    <section className="notice notification-prompt" aria-label={t("push.prompt.title")}>
      <p><strong>{t("push.prompt.title")}</strong></p>
      <p>{t("push.prompt.text")}</p>
      {failed && <p role="alert">{t("push.enableFailed")}</p>}
      <div className="actions">
        <button type="button" className="button" disabled={busy} onClick={() => void enable()}>{t("push.prompt.yes")}</button>
        <button type="button" className="button button-quiet" disabled={busy} onClick={later}>{t("push.prompt.later")}</button>
      </div>
    </section>
  );
}
