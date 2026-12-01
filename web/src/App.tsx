import { useCallback, useEffect, useMemo, useState } from "react";
import type { Profile } from "../../server/src/api.ts";
import { Shell } from "./components/Shell.tsx";
import type { Installer } from "./device/install.ts";
import { translator } from "./i18n/index.ts";
import { useRoute } from "./router.ts";
import { expireSession, startSession, type SessionDeps, type SessionState } from "./session/session.ts";
import { History } from "./views/History.tsx";
import { Settings } from "./views/Settings.tsx";
import { SignedOut } from "./views/SignedOut.tsx";
import type { ViewProps } from "./views/types.ts";
import { Week } from "./views/Week.tsx";

export interface AppDeps extends SessionDeps {
  installer: Installer | null;
  now(): Date;
  assign(url: string): void;
}

export function App({ deps }: { deps: AppDeps }) {
  const [state, setState] = useState<SessionState | null>(null);
  const { route } = useRoute();
  const locale = state?.kind === "signedIn" ? state.profile.locale : "fr";
  const t = useMemo(() => translator(locale), [locale]);

  const start = useCallback(async () => {
    const next = await startSession(deps, location.search);
    // Les paramètres du retour de Steam ne servent qu'une fois.
    if (next.kind === "signedIn" && /[?&](inscription|erreur)=/.test(location.search)) {
      history.replaceState(null, "", location.pathname);
    }
    setState(next);
  }, [deps]);

  useEffect(() => { void start(); }, [start]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const disconnected = state?.kind === "unreachable" || (state?.kind === "signedIn" && state.offline);
  useEffect(() => {
    if (!disconnected) return;
    const retry = () => void start();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [disconnected, start]);

  const onExpired = useCallback(() => setState(expireSession(deps)), [deps]);
  const onProfile = useCallback((profile: Profile) => {
    deps.store.saveProfile(profile);
    setState((previous) => (previous?.kind === "signedIn" ? { ...previous, profile } : previous));
  }, [deps]);

  if (state === null) return <p className="loading" role="status">{t("app.loading")}</p>;
  if (state.kind === "unreachable") {
    return (
      <main className="welcome">
        <h1>{t("app.name")}</h1>
        <p role="alert">{t("error.unreachable")}</p>
        <button type="button" className="button" onClick={() => void start()}>{t("action.retry")}</button>
      </main>
    );
  }
  if (state.kind === "signedOut") {
    return <SignedOut deps={deps} t={t} state={state} onSignedUp={() => {
      history.replaceState(null, "", "/");
      void start();
    }} />;
  }

  const view: ViewProps = {
    deps, t, profile: state.profile, offline: state.offline, onExpired, onProfile, onSession: setState,
  };
  return (
    <Shell route={route} t={t} offline={view.offline}>
      {route.name === "week" && <Week {...view} weekStart={route.weekStart} game={route.game} />}
      {route.name === "history" && <History {...view} />}
      {route.name === "settings" && <Settings {...view} />}
    </Shell>
  );
}
