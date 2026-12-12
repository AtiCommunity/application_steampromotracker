import { directionOf } from "../../server/src/locales.ts";
import { useDictionary } from "./i18n/useDictionary.ts";
import { type OpenLive } from "./data/useLive.ts";
import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Country, GeoResponse, Profile } from "../../server/src/api.ts";
import { Brand } from "./components/Brand.tsx";
import { RegionNotice } from "./components/RegionNotice.tsx";
import { RegionPicker } from "./components/RegionPicker.tsx";
import { PageSkeleton } from "./components/Skeleton.tsx";
import { Shell } from "./components/Shell.tsx";
import { CURRENCIES } from "./format.ts";
import type { ClientError } from "./api/client.ts";
import type { Installer } from "./device/install.ts";
import type { VisitorPrefs, VisitorSettings } from "./device/visitor.ts";
import { translator } from "./i18n/index.ts";
import { forgetMemory } from "./data/memory.ts";
import { useRoute } from "./router.ts";
import { expireSession, startSession, type SessionDeps, type SessionState, signOut } from "./session/session.ts";
import { Visitor } from "./views/Visitor.tsx";
import type { ViewProps } from "./views/types.ts";
import { Week } from "./views/Week.tsx";

// Ces deux pages ne servent pas à chaque visite : leur code ne se charge qu'à l'ouverture.
// Les morceaux restent dans la coquille du service worker (`build/shell.ts`), donc disponibles hors connexion.
const History = lazy(() => import("./views/History.tsx").then((m) => ({ default: m.History })));
const Settings = lazy(() => import("./views/Settings.tsx").then((m) => ({ default: m.Settings })));

export interface AppDeps extends SessionDeps {
  installer: Installer | null;
  /** Pays, langue et bandeau d'un visiteur sans compte. */
  visitor: VisitorPrefs;
  /** La langue du navigateur, d'où se déduisent les réglages d'un premier visiteur. */
  language: string;
  /** Ouvre le flux d'événements du serveur ; absent ou `null` : pas de bandeau, seule la relecture au retour sur l'onglet agit. */
  live?: OpenLive;
  now(): Date;
  assign(url: string): void;
}

export function App({ deps }: { deps: AppDeps }) {
  const [state, setState] = useState<SessionState | null>(null);
  const { route } = useRoute();
  const [visitorSettings, setVisitorSettings] = useState<VisitorSettings>(() => deps.visitor.read(deps.language));
  const locale = state?.kind === "signedIn" ? state.profile.locale : state?.kind === "signedOut" ? visitorSettings.locale : "fr";
  const dictionary = useDictionary(locale);
  const t = useMemo(() => translator(locale), [locale, dictionary]);

  // Chaque changement de session périme les vérifications encore en route.
  const turn = useRef(0);
  /** Le compte à l'écran, lu par les réponses tardives pour savoir si elles le concernent encore. */
  const shown = useRef<string | undefined>(undefined);
  const owner = state?.kind === "signedIn" ? state.profile.steamid : undefined;

  const show = useCallback((next: SessionState | null) => {
    shown.current = next?.kind === "signedIn" ? next.profile.steamid : undefined;
    setState(next);
  }, []);
  const onSession = useCallback((next: SessionState) => {
    turn.current++;
    if (next.kind !== "signedIn") forgetMemory();
    show(next);
  }, [show]);

  /** Le pays de l'IP, demandé une seule fois par page, seulement à un visiteur sans réglage gardé ni compte. */
  const geo = useRef<Promise<Country | null> | null>(null);
  const start = useCallback(async () => {
    const mine = ++turn.current;
    let next: SessionState | null = null;
    while (next === null) {
      let visitor = deps.visitor.read(deps.language);
      if (!deps.visitor.hasSaved() && !deps.store.profile()) {
        geo.current ??= deps.api<GeoResponse>("GET", "/api/public/geo").then((r) => (r.ok ? r.data.country : null));
        const detected = await geo.current;
        if (mine !== turn.current) return;
        if (detected && !deps.visitor.hasSaved()) {
          visitor = { ...visitor, country: detected };
          setVisitorSettings(visitor);
        }
      }
      next = await startSession(deps, location.search, visitor);
      if (mine !== turn.current) return;
    }
    // Les paramètres du retour de Steam ne servent qu'une fois.
    if (next.kind === "signedIn" && /[?&]erreur=/.test(location.search)) {
      history.replaceState(null, "", location.pathname);
    }
    show(next);
  }, [deps, show]);

  useEffect(() => { void start(); }, [start]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = directionOf(locale);
  }, [locale]);

  // Le serveur garde le nom de chaque appareil connecté, pour la liste des Paramètres.
  const online = state?.kind === "signedIn" && !state.offline;
  useEffect(() => {
    if (online && owner !== undefined) void deps.api("PUT", "/api/session/device", { deviceName: deps.push.name() });
  }, [deps, online, owner]);

  const disconnected = state?.kind === "unreachable" || (state?.kind === "signedIn" && state.offline);
  useEffect(() => {
    if (!disconnected) return;
    const retry = () => void start();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [disconnected, start]);

  // Un autre onglet s'est déconnecté ou a changé de compte : le stockage est commun.
  useEffect(() => {
    if (owner === undefined) return;
    const changed = () => {
      const pending = deps.store.logoutPending();
      const stored = deps.store.profile()?.steamid;
      if (!pending && stored === owner) return;
      if (!pending && stored !== undefined) {
        show(null);
        void start();
      } else {
        onSession({ kind: "signedOut", notice: null });
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [deps, owner, onSession, show, start]);

  const onExpired = useCallback(() => {
    if (shown.current !== owner || deps.store.logoutPending()) return;
    onSession(expireSession(deps));
  }, [deps, owner, onSession]);
  const onProfile = useCallback((profile: Profile) => {
    if (shown.current !== owner || profile.steamid !== owner || deps.store.logoutPending()) return;
    deps.store.saveProfile(profile);
    setState((previous) => (previous?.kind === "signedIn" ? { ...previous, profile } : previous));
  }, [deps, owner]);

  const [keptRegion, setKeptRegion] = useState<string | null>(() => deps.store.keptRegion());
  const [regionBusy, setRegionBusy] = useState(false);
  const [regionError, setRegionError] = useState<ClientError | null>(null);
  async function changeRegion(change: Partial<Pick<Profile, "country" | "locale">>) {
    setRegionBusy(true);
    setRegionError(null);
    const result = await deps.api<Profile>("PATCH", "/api/me", change);
    if (result.ok) onProfile(result.data);
    else if (result.error === "not_signed_in") onExpired();
    else setRegionError(result.error);
    setRegionBusy(false);
  }

  // Premier chargement : la coquille (barre, pied de page) s'affiche tout de suite, avec des squelettes.
  if (state === null) {
    return <Shell route={route} t={t} offline={false} visitor><PageSkeleton route={route} t={t} /></Shell>;
  }
  if (state.kind === "unreachable") {
    return (
      <main className="welcome">
        <h1 className="welcome-brand"><Brand t={t} /></h1>
        <p role="alert">{t("error.unreachable")}</p>
        <button type="button" className="button" onClick={() => void start()}>{t("action.retry")}</button>
      </main>
    );
  }
  if (state.kind === "signedOut") {
    return (
      <Visitor deps={deps} t={t} state={state} settings={visitorSettings}
        onSettings={(next) => { deps.visitor.save(next); setVisitorSettings(next); }} />
    );
  }

  const view: ViewProps = {
    deps, t, profile: state.profile, offline: state.offline, onExpired, onProfile, onSession,
  };
  // Pays et langue : à la barre du haut, sur toutes les pages. Un changement recharge ce que montre l'écran.
  const region = (
    <div className="topbar-region">
      <RegionPicker country={state.profile.country} locale={state.profile.locale} t={t}
        countries={Object.keys(CURRENCIES) as Country[]} disabled={view.offline || regionBusy}
        onCountry={(country) => void changeRegion({ country })} onLocale={(next) => void changeRegion({ locale: next })} />
    </div>
  );
  const { country, detectedCountry } = state.profile;
  const pair = `${country}:${detectedCountry}`;
  const mismatch = route.name === "week" && !view.offline && detectedCountry !== null && detectedCountry !== country && keptRegion !== pair;
  return (
    <Shell route={route} t={t} offline={view.offline} actions={region}>
      {mismatch && (
        <RegionNotice country={country} detected={detectedCountry} locale={state.profile.locale} disabled={regionBusy} t={t}
          onBack={() => void changeRegion({ country: detectedCountry })}
          onKeep={() => { deps.store.keepRegion(pair); setKeptRegion(pair); }} />
      )}
      {regionError && <div className="page page-banner"><p className="notice notice-error" role="alert">{t(`error.${regionError}`)}</p></div>}
      <Fragment key={`${state.profile.country}:${state.profile.locale}`}>
        {route.name === "week" && <Week {...view} weekStart={route.weekStart} category={route.category} game={route.game}
          show={route.show ?? null} sort={route.sort ?? null} dir={route.dir ?? null} />}
        <Suspense fallback={<PageSkeleton route={route} t={t} />}>
          {route.name === "history" && <History {...view} />}
          {route.name === "settings" && <Settings {...view} onSignOut={() => void signOut(deps, onSession).then(onSession)} />}
        </Suspense>
      </Fragment>
    </Shell>
  );
}
