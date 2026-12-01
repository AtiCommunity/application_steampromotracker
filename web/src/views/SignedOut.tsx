import { useState, type FormEvent, type MouseEvent } from "react";
import { Brand } from "../components/Brand.tsx";
import type { MessageKey, Translate } from "../i18n/index.ts";
import { flushPendingLogout, type SessionState } from "../session/session.ts";
import type { AppDeps } from "../App.tsx";

const STEAM_START = "/api/auth/steam/start";

export function SignedOut({ deps, t, state, onSignedUp }: {
  deps: AppDeps; t: Translate;
  state: Extract<SessionState, { kind: "signedOut" }>;
  onSignedUp(): void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(event: MouseEvent) {
    if (!deps.store.logoutPending()) return;
    // Sans cela, la nouvelle session serait fermée au chargement suivant.
    event.preventDefault();
    if (await flushPendingLogout(deps)) deps.assign(STEAM_START);
    else setError("error.offline");
  }

  async function signUp(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await deps.api("POST", "/api/signup", { code: code.trim() });
    setBusy(false);
    if (result.ok) onSignedUp();
    else setError(`error.${result.error}`);
  }

  return (
    <main className="welcome">
      <h1 className="welcome-brand"><Brand t={t} /></h1>
      <p>{t("signedout.intro")}</p>
      {state.notice && <p className="notice" role="status">{t(`notice.${state.notice}`)}</p>}
      {error && <p className="notice notice-error" role="alert">{t(error)}</p>}
      {state.signup && (
        <form className="panel" onSubmit={signUp}>
          <p>{t("signup.intro")}</p>
          <label htmlFor="code">{t("signup.code")}</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={64}
            autoComplete="off" autoCapitalize="none" spellCheck={false} required />
          <button type="submit" className="button" disabled={busy}>{t("signup.submit")}</button>
        </form>
      )}
      <a className={state.signup ? "button button-quiet" : "button"} href={STEAM_START} onClick={signIn}>
        {t("signedout.steam")}
      </a>
      <p className="unaffiliated">{t("app.unaffiliated")}</p>
    </main>
  );
}
