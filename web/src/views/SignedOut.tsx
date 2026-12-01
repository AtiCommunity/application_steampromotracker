import { useState, type MouseEvent } from "react";
import { Brand } from "../components/Brand.tsx";
import type { MessageKey, Translate } from "../i18n/index.ts";
import { flushPendingLogout, type SessionState } from "../session/session.ts";
import type { AppDeps } from "../App.tsx";

const STEAM_START = "/api/auth/steam/start";

export function SignedOut({ deps, t, state }: {
  deps: AppDeps; t: Translate;
  state: Extract<SessionState, { kind: "signedOut" }>;
}) {
  const [error, setError] = useState<MessageKey | null>(null);

  async function signIn(event: MouseEvent) {
    if (!deps.store.logoutPending()) return;
    // Sans cela, la nouvelle session serait fermée au chargement suivant.
    event.preventDefault();
    if (await flushPendingLogout(deps)) deps.assign(STEAM_START);
    else setError("error.offline");
  }

  return (
    <main className="welcome">
      <h1 className="welcome-brand"><Brand t={t} /></h1>
      <p>{t("signedout.intro")}</p>
      {state.notice && <p className="notice" role="status">{t(`notice.${state.notice}`)}</p>}
      {error && <p className="notice notice-error" role="alert">{t(error)}</p>}
      <a className="button" href={STEAM_START} onClick={signIn}>
        {t("signedout.steam")}
      </a>
      <p className="unaffiliated">{t("app.unaffiliated")}</p>
    </main>
  );
}
