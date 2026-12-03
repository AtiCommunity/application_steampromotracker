import { useState, type MouseEvent } from "react";
import { Shell } from "../components/Shell.tsx";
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
    <Shell route={null} t={t} offline={false}>
      <div className="welcome">
        <section className="welcome-card" aria-labelledby="signin-title">
          <h1 id="signin-title">{t("signedout.title")}</h1>
          <p className="welcome-intro">{t("signedout.intro")}</p>
          {state.notice && <p className="notice" role="status">{t(`notice.${state.notice}`)}</p>}
          {error && <p className="notice notice-error" role="alert">{t(error)}</p>}
          <a className="button welcome-button" href={STEAM_START} onClick={signIn}>
            {t("signedout.steam")}
          </a>
          <ul className="welcome-points" aria-label={t("signedout.points")}>
            <li>{t("signedout.noPassword")}</li>
            <li>{t("signedout.autoAccount")}</li>
          </ul>
        </section>
      </div>
    </Shell>
  );
}
