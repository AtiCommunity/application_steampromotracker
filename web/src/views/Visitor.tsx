import { STORE_LIST } from "../stores.ts";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { Country, WeekResponse } from "../../../server/src/api.ts";
import { CategoryTabs } from "../components/CategoryTabs.tsx";
import { GameSheet } from "../components/GameSheet.tsx";
import { RegionPicker } from "../components/RegionPicker.tsx";
import { Link } from "../components/Link.tsx";
import { Shell } from "../components/Shell.tsx";
import { HomeSkeleton } from "../components/Skeleton.tsx";
import { DEFAULT_LIST_QUERY, NATURAL_DIRECTION, useList, type ListQuery } from "../data/useList.ts";
import { usePublicHome } from "../data/usePublicHome.ts";
import { useWeekTags } from "../data/useWeekTags.ts";
import type { VisitorSettings } from "../device/visitor.ts";
import type { MessageKey, Translate } from "../i18n/index.ts";
import { closeGame, go, useRoute } from "../router.ts";
import { flushPendingLogout, type SessionState } from "../session/session.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import type { AppDeps } from "../App.tsx";
import { formatWeek } from "../format.ts";
import { LiveBanner } from "../components/LiveBanner.tsx";
import { LiveContext } from "../data/liveContext.ts";
import { useLive } from "../data/useLive.ts";
import { VisitorHistory } from "./VisitorHistory.tsx";
import { Home } from "./week/Home.tsx";
import { ListView } from "./week/ListView.tsx";

const STEAM_START = "/api/auth/steam/start";
const COUNTRIES: readonly Country[] = STORE_LIST;
const PERKS = ["forYou", "wishlist", "gifts", "follow"] as const;

/** Le bouton de connexion : une déconnexion restée en attente est d'abord terminée, sinon la nouvelle session serait fermée. */
function useSteamSignIn(deps: AppDeps) {
  const [error, setError] = useState<MessageKey | null>(null);
  async function onClick(event: MouseEvent) {
    if (!deps.store.logoutPending()) return;
    event.preventDefault();
    if (await flushPendingLogout(deps)) deps.assign(STEAM_START);
    else setError("error.offline");
  }
  return { error, onClick };
}

export function Visitor({ deps, t, state, settings, onSettings }: {
  deps: AppDeps; t: Translate; state: Extract<SessionState, { kind: "signedOut" }>;
  settings: VisitorSettings; onSettings(next: VisitorSettings): void;
}) {
  const signIn = useSteamSignIn(deps);
  const { route } = useRoute();
  // Une semaine passée (ouverte depuis l'historique) ou la dernière.
  const requested = route.name === "week" ? route.weekStart : null;
  const { home, retry, reload } = usePublicHome(deps.api, settings.country, settings.locale, requested);
  const [closed, setClosed] = useState(() => deps.visitor.bannerClosed());
  const banner = useRef<HTMLElement>(null);
  const wide = useMediaQuery("(min-width: 700px)");

  // Le visiteur a l'accueil, « Tout » et l'historique : les réglages et le reste le ramènent à l'accueil (un jeu ouvert reste ouvert).
  const history = route.name === "history";
  // Une semaine passée n'a pas d'accueil : sans catégorie, c'est « Tout ».
  const pastHome = route.name === "week" && route.weekStart !== null && route.category === null;
  const stray = route.name === "settings" || (route.name === "week" && route.category !== null && route.category !== "all");
  useEffect(() => {
    if (pastHome) go({ name: "week", weekStart: requested, category: "all", game: route.name === "week" ? route.game : null }, { replace: true });
    else if (stray) go({ name: "week", weekStart: null, category: null, game: route.name === "week" ? route.game : null }, { replace: true });
  }, [stray, pastHome, route]);

  const data = home.kind === "ready" ? home.data : null;
  const week: WeekResponse | null = data && {
    weekStart: data.weekStart ?? "", minDiscount: 50, total: 0, hidden: 0, taste: false, wishlistState: "none",
    leads: { forYou: [], gifts: [], wishlist: [], followed: [], ...data.leads },
  };
  const everyone = data ? Object.values(data.leads).flat() : [];
  const game = route.name === "week" ? route.game : null;
  const past = requested !== null;
  const inAll = route.name === "week" && (route.category === "all" || pastHome);
  // Seuls les réglages sans compte comptent : « Recommandé » et les sous-ensembles du compte retombent sur Tout, par remise.
  const show = inAll && (route.show === "news" || route.show === "ending" || route.show === "discounts") ? route.show : null;
  const routeSort = inAll && route.sort && route.sort !== "recommended" ? route.sort : null;
  const start: ListQuery = { ...DEFAULT_LIST_QUERY, sort: routeSort ?? "discount",
    direction: routeSort ? (inAll && route.dir) || NATURAL_DIRECTION[routeSort] : "desc" };
  const listKey = `${show}:${routeSort}:${inAll && route.dir}:${data?.country}:${settings.locale}`;
  const [typed, setTyped] = useState<{ key: string; query: ListQuery }>({ key: listKey, query: start });
  const listQuery = typed.key === listKey ? typed.query : start;
  const source = data ? { country: data.country, locale: settings.locale } : undefined;
  const listProps = { deps, offline: false, onExpired: () => undefined };
  const fetched = useList(inAll && data?.weekStart ? data.weekStart : null, show ?? "all", listQuery, listProps, 1, source);
  // Le lien avec le serveur : un bandeau après une collecte ; relecture silencieuse au retour sur l'onglet.
  const reloadAll = () => { reload(); fetched.refetch(); };
  const reloadRef = useRef(reloadAll);
  reloadRef.current = reloadAll;
  const live = useLive({ open: deps.live, enabled: true, onStale: () => reloadRef.current() });
  const [tagsWanted, setTagsWanted] = useState(false);
  const weekTags = useWeekTags(inAll && data?.weekStart ? data.weekStart : null, 1, tagsWanted, listProps, source);
  const selected = game === null ? null
    : (inAll ? fetched.games : everyone).find((g) => g.appid === game) ?? null;
  // La fiche est toujours un volet à part, par-dessus la liste : celle-ci ne bouge pas.
  const modal = true;
  const empty = data !== null && everyone.length === 0;

  const setBanner = (shut: boolean) => {
    if (shut) deps.visitor.closeBanner(); else deps.visitor.openBanner();
    setClosed(shut);
  };
  const reopen = () => {
    setBanner(false);
    window.setTimeout(() => banner.current?.focus(), 0);
  };
  const login = (className: string) => (
    <a className={className} href={STEAM_START} onClick={(event) => void signIn.onClick(event)}>{t("signedout.steam")}</a>
  );
  const countries = data && data.countries.length > 0 ? data.countries : COUNTRIES;
  const actions = (
    <>
      <div className="topbar-region">
        <RegionPicker country={data?.country ?? settings.country} locale={settings.locale} countries={countries} t={t}
          onCountry={(country) => onSettings({ ...settings, country })} onLocale={(locale) => onSettings({ ...settings, locale })} />
      </div>
      {login("button visitor-login topbar-login")}
    </>
  );
  const tabs = past ? null : <CategoryTabs weekStart={requested} current={inAll ? "all" : null} t={t} />;
  const openGame = (appid: number) => go({ name: "week", weekStart: requested, category: inAll ? "all" : null,
    ...(show && { show }), ...(routeSort && { sort: routeSort }), game: appid });

  return (
    <LiveContext.Provider value={{ signal: live.signal, weekStart: null, visitor: { country: data?.country ?? settings.country, locale: settings.locale, week: requested } }}>
    <Shell route={history ? { name: "history" } : { name: "week", weekStart: requested, category: null, game: null }} t={t} offline={false} actions={actions} visitor>
      {history ? (
        <VisitorHistory deps={deps} t={t} country={data?.country ?? settings.country} locale={settings.locale} />
      ) : (
      <div className={selected ? "week week-open" : "week"}>
        <div className="week-list" inert={selected !== null && modal}>
          {wide && tabs && <div className="tabs-bar">{tabs}</div>}
          <div className="page">
            <header className="view-header">
              <div>
                {past && <Link to={{ name: "history" }} className="back-link">{t("history.back")}</Link>}
                <h1>{data?.weekStart ? formatWeek(data.weekStart, settings.locale) : t("nav.week")}</h1>
              </div>
            </header>
            {!wide && tabs}
            {state.notice && <p className="notice" role="status">{t(`notice.${state.notice}`)}</p>}
            {signIn.error && <p className="notice notice-error" role="alert">{t(signIn.error)}</p>}
            {!closed ? (
              <section ref={banner} id="visitor-banner" tabIndex={-1} className="visitor-banner" aria-labelledby="visitor-banner-title">
                <button type="button" className="visitor-close" aria-label={t("visitor.close")} onClick={() => setBanner(true)}>×</button>
                <h2 id="visitor-banner-title">{t("visitor.preview")}</h2>
                <p className="muted">{t("visitor.unlock")}</p>
                <ul className="visitor-perks">
                  {PERKS.map((perk) => (
                    <li key={perk}><strong>{t(`visitor.${perk}.title`)}</strong><span>{t(`visitor.${perk}.text`)}</span></li>
                  ))}
                </ul>
                <p className="visitor-cta">{login("button button-steam")}<span className="muted">{t("visitor.free")}</span></p>
              </section>
            ) : (
              <p><button type="button" className="button button-quiet" onClick={reopen}>{t("visitor.reopen")}</button></p>
            )}
            {home.kind === "loading" && <HomeSkeleton t={t} visitor />}
            {home.kind === "error" && (
              <div role="alert">
                <p className="notice notice-error">{t(`error.${home.error}`)}</p>
                <button type="button" className="button" onClick={retry}>{t("action.retry")}</button>
              </div>
            )}
            {empty && <p>{t("visitor.empty")}</p>}
            {week && !empty && !inAll && (
              <Home week={week} weekStart={requested} locale={settings.locale} t={t} selected={game} onOpen={openGame} visitor />
            )}
            {week && inAll && (
              <ListView key={show ?? "all"} list={fetched} category={show ?? "all"} show={show ?? "all"} visitor
                onShow={(next) => go({ name: "week", weekStart: requested, category: "all", show: next === "all" ? null : next as "news" | "ending" | "discounts", game: null })}
                week={week} query={listQuery} locale={settings.locale} country={data!.country}
                weekTags={weekTags} onTagsWanted={() => setTagsWanted(true)} t={t} selected={game} preview={false}
                discount={null} offline={false} api={deps.api} weekSaved={false}
                onQuery={(query) => setTyped({ key: listKey, query })} onOpen={openGame} />
            )}
          </div>
        </div>
        {selected && (
          <GameSheet game={selected} locale={settings.locale} t={t} modal={modal} onClose={() => closeGame()}
            api={deps.api} offline={false} visitor={{ country: data!.country }} />
        )}
      </div>
      )}
      {live.stale && !live.dismissed && (
        <LiveBanner t={t} otherDevice={false} onDismiss={live.dismiss} onRefresh={() => { live.clear(); reloadAll(); }} />
      )}
    </Shell>
    </LiveContext.Provider>
  );
}
