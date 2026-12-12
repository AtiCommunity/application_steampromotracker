import { useCallback, useEffect, useRef, useState } from "react";
import type { Game, ListDirection, ListSort, Profile, WeekResponse } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import { DiscountFilter, type Discount } from "../components/DiscountFilter.tsx";
import { Link } from "../components/Link.tsx";
import { CategoryTabs } from "../components/CategoryTabs.tsx";
import { GameSheet } from "../components/GameSheet.tsx";
import { Notices } from "../components/Notices.tsx";
import type { Category, Show } from "../data/categories.ts";
import { MarksProvider, useMarksController } from "../data/marks.tsx";
import { isFirstCollectPending, weekNotices } from "../data/notices.ts";
import { DEFAULT_LIST_QUERY, NATURAL_DIRECTION, useList, type ListQuery } from "../data/useList.ts";
import { useWeekTags } from "../data/useWeekTags.ts";
import { useLive } from "../data/useLive.ts";
import { useWeek } from "../data/useWeek.ts";
import { LiveContext } from "../data/liveContext.ts";
import { LiveBanner } from "../components/LiveBanner.tsx";
import { formatDate, formatWeek } from "../format.ts";
import { closeGame, go, setSharing } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import type { ViewProps } from "./types.ts";
import { HomeSkeleton, ListSkeleton } from "../components/Skeleton.tsx";
import { Home } from "./week/Home.tsx";
import { ListView } from "./week/ListView.tsx";

export function Week({ weekStart: requested, category: asked, game, show, sort, dir, ...props }:
  ViewProps & { weekStart: string | null; category: Category | null; game: number | null;
    show: Show | null; sort: ListSort | null; dir: ListDirection | null }) {
  // Une semaine passée n'a pas d'accueil : sans catégorie, c'est « Tout » (l'adresse est corrigée plus bas).
  const past = requested !== null;
  const page: Category | null = past && asked === null ? "all" : asked;
  // Dans « Tout », le filtre « Afficher » lit la liste d'une catégorie ; la page reste « Tout ».
  const category: Category | null = page === "all" && show ? show : page;
  const { profile, t, deps, offline, onProfile, onExpired } = props;
  const { weeks, weekStart, week, refresh, reload, reloadWeek } = useWeek(requested, props);
  const [refreshing, setRefreshing] = useState(false);

  const data = weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data : null;
  const shownWeek = week?.kind === "fresh" || week?.kind === "saved" ? week.data : null;
  const total = shownWeek?.total ?? null;
  const hidden = shownWeek?.hidden ?? 0;
  const savedAt = week?.kind === "saved" ? week.savedAt : weeks?.kind === "saved" ? weeks.savedAt : null;
  const error = week?.kind === "missing" ? week.error : weeks?.kind === "missing" && !shownWeek ? weeks.error : null;
  // Première collecte pas encore faite (compte ou catalogue du pays) et rien à montrer : squelette et message d'attente.
  const firstCollect = data !== null && isFirstCollectPending(data) && (total ?? 0) === 0 && !error;

  // L'accueil n'existe que pour la semaine courante : `/semaines/<date>` sans catégorie mène à « Tout », ou à l'accueil si c'est la semaine courante.
  const latest = data?.weeks[0]?.weekStart ?? null;
  // La semaine en cours, même demandée par son adresse, garde son classement par goûts.
  const archived = past && requested !== latest;
  useEffect(() => {
    if (!past || asked !== null || latest === null) return;
    go(requested === latest
      ? { name: "week", weekStart: null, category: null, game }
      : { name: "week", weekStart: requested, category: "all", game }, { replace: true });
  }, [past, asked, latest, requested, game]);

  const wide = useMediaQuery("(min-width: 700px)");
  // La fiche est toujours un volet à part, par-dessus la liste : celle-ci ne bouge pas.
  const modal = true;
  // Recherche et tri repartent à zéro d'une catégorie ou d'une semaine à l'autre.
  // Une adresse peut ouvrir Tout déjà trié (« Tout voir ») : ce tri est le point de départ de la liste.
  // Une semaine passée n'a plus de classement par goûts : son tri de départ est la remise.
  const base: ListQuery = archived ? { ...DEFAULT_LIST_QUERY, sort: "discount", direction: NATURAL_DIRECTION.discount } : DEFAULT_LIST_QUERY;
  const wanted = sort === "recommended" && archived ? null : sort;
  const start: ListQuery = wanted ? { ...base, sort: wanted, direction: dir ?? NATURAL_DIRECTION[wanted] } : base;
  const listKey = `${weekStart}:${category}:${sort}:${dir}`;
  const [typed, setTyped] = useState<{ key: string; query: ListQuery } | null>(null);
  const listQuery = typed?.key === listKey ? typed.query : start;
  const setListQuery = (query: ListQuery) => setTyped({ key: listKey, query });
  const applied = shownWeek?.minDiscount ?? profile.minDiscount;
  // Une semaine demandée par son adresse n'est lue qu'une fois la semaine en cours connue : son tri de départ en dépend.
  const fetched = useList(category !== null && shownWeek && (!past || latest !== null) ? shownWeek.weekStart : null, category, listQuery, props, applied);
  // Les étiquettes ne sont lues qu'à la première ouverture de leur liste.
  const [tagsWanted, setTagsWanted] = useState(false);
  const weekTags = useWeekTags(category !== null && shownWeek ? shownWeek.weekStart : null, applied, tagsWanted, props);
  const everyone = [...(shownWeek ? Object.values(shownWeek.leads).flat() : []), ...fetched.games];
  // Suivre ou masquer : le jeu vient de l'accueil ou de la liste ouverte ; la fiche d'un jeu masqué se ferme.
  const marks = useMarksController(props, (appid) => everyone.find((item) => item.appid === appid),
    (appid) => { if (game === appid) closeGame(); },
    // Suivre ou ne plus suivre : l'écran a déjà changé ; la semaine (et la liste « Suivis » ouverte) se resynchronisent en silence.
    () => { void reloadWeek(); if (category === "followed") fetched.refetch(); });
  // Le lien avec le serveur : un signal n'affiche qu'un bandeau ; la relecture se fait au clic, ou en silence au retour sur l'onglet.
  const reloadAll = () => { void refresh(); fetched.refetch(); };
  const reloadRef = useRef(reloadAll);
  reloadRef.current = reloadAll;
  const live = useLive({
    open: deps.live, enabled: !offline, onStale: () => reloadRef.current(),
    onAccount: (scope) => {
      if (scope === "marks") void marks.applyRemote(everyone.map((item) => item.appid));
      if (scope === "profile") void deps.api<Profile>("GET", "/api/me").then((result) => { if (result.ok) onProfile(result.data); });
    },
  });
  // Un jeu masqué disparaît de l'accueil et de la liste sans attendre une relecture.
  const visible = (games: Game[]) => games.filter((item) => !marks.hidden.has(item.appid));
  // Suivis, sans attendre le serveur : un jeu qu'on ne suit plus part, un jeu suivi (déjà vu à l'écran) arrive.
  const list = { ...fetched, games: visible(fetched.games).filter((item) => category !== "followed" || !marks.changed(item.appid) || marks.followed(item)) };
  const followedLead = (lead: Game[]): Game[] => {
    const kept = lead.filter((item) => !marks.changed(item.appid) || marks.followed(item));
    const added = everyone.filter((item) => item.endedAt === null && marks.changed(item.appid) && marks.followed(item) && !kept.some((k) => k.appid === item.appid)
      && !lead.some((k) => k.appid === item.appid));
    const unique = [...kept, ...added.filter((item, i) => added.findIndex((o) => o.appid === item.appid) === i)];
    return unique.sort((a, b) => b.discountPct - a.discountPct || a.name.localeCompare(b.name)).slice(0, 5);
  };
  const shownLeads = shownWeek
    ? { ...shownWeek, leads: Object.fromEntries(Object.entries(shownWeek.leads).map(([k, v]) =>
      [k, k === "followed" ? followedLead(visible(v)) : visible(v)])) as WeekResponse["leads"] }
    : null;
  const leads = shownLeads ? Object.values(shownLeads.leads).flat() : [];
  const selected = game === null ? null
    : (category === null ? leads : list.games).find((item) => item.appid === game) ?? null;
  // Une adresse qui désigne un jeu absent de l'accueil perd son paramètre ; une liste n'est lue que par pages.
  const unknown = game !== null && category === null && shownWeek !== null && selected === null
    && (requested === null || shownWeek.weekStart === requested);
  useEffect(() => {
    if (unknown) go({ name: "week", weekStart: requested, category: page, show, sort, dir, game: null }, { replace: true });
  }, [unknown, requested, category]);
  // Le lien d'une fiche porte le pays et la langue du compte (aperçu Discord) ; une adresse ouverte sans eux les reçoit.
  useEffect(() => {
    setSharing({ country: profile.country, locale: profile.locale });
    // Un jeu absent de la semaine perd son paramètre (ci-dessus) : inutile de lui en ajouter d'autres, ils le rendraient.
    if (game === null || unknown) return;
    const query = new URLSearchParams(location.search);
    if (query.get("pays") !== profile.country || query.get("langue") !== profile.locale) {
      go({ name: "week", weekStart: requested, category: page, show, sort, dir, game }, { replace: true });
    }
  }, [game, unknown, profile.country, profile.locale]);
  // Dans une catégorie, un grand écran montre le jeu à côté de la liste : pas de fiche par-dessus.
  const preview = useMediaQuery("(min-width: 1100px)") && category !== null;
  const sheetGame = preview ? null : selected;
  const close = useCallback(() => closeGame(), []);

  // Parcourir l'aperçu ne remplit pas l'historique.
  const open = (appid: number) =>
    go({ name: "week", weekStart: requested, category: page, show, sort, dir, game: appid }, { replace: preview });

  // La remise est enregistrée sur le compte, puis la semaine relue : le serveur applique le filtre.
  const [choice, setChoice] = useState<number | null>(null);
  const [choiceError, setChoiceError] = useState<ClientError | null>(null);
  async function chooseDiscount(value: number) {
    if (choice !== null || value === applied) return;
    setChoice(value);
    setChoiceError(null);
    const result = await deps.api<Profile>("PATCH", "/api/me", { minDiscount: value });
    if (result.ok) {
      onProfile(result.data);
      await reload();
    } else if (result.error === "not_signed_in") onExpired();
    else setChoiceError(result.error);
    setChoice(null);
  }
  const discount: Discount = { value: choice ?? applied, busy: choice !== null, disabled: offline, onChange: (v) => void chooseDiscount(v) };

  async function update() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  const tabs = past ? null : <CategoryTabs weekStart={requested} current={page} t={t} />;

  return (
    <MarksProvider value={marks}>
    <LiveContext.Provider value={{ signal: live.signal, weekStart: shownWeek?.weekStart ?? null }}>
    <div className={sheetGame ? "week week-open" : "week"}>
      <div className="week-list" inert={sheetGame !== null && modal}>
      {/* Grand écran : les catégories forment une seconde barre, au-dessus du titre. */}
      {wide && tabs && <div className="tabs-bar">{tabs}</div>}
      <div className="page">
      <header className="view-header">
        <div>
          {past && <Link to={{ name: "history" }} className="back-link">{t("history.back")}</Link>}
          {!past && page !== null && page !== "all" && (
            <Link to={{ name: "week", weekStart: requested, category: null, game: null }} className="back-link">{t("home.back")}</Link>
          )}
          <h1>{weekStart ? formatWeek(weekStart, profile.locale) : t("nav.week")}</h1>
          {page !== null && page !== "all" && <h2 className="rubric">{t(`category.${page}`)}</h2>}
        </div>
        <div className="view-actions">
          {/* Sur l'accueil, la remise est dans l'en-tête ; dans une catégorie, elle est dans la barre de recherche. */}
          {shownWeek && category === null && (total! > 0 || hidden > 0) && <DiscountFilter discount={discount} t={t} compact />}
          <button type="button" className="button button-quiet" onClick={() => void update()} disabled={refreshing}>
            {t("action.refresh")}
          </button>
        </div>
      </header>
      {!wide && tabs}
      {savedAt && <p className="muted">{t("week.saved", { date: formatDate(savedAt, profile.locale) })}</p>}
      {data && <Notices notices={weekNotices(data, profile).filter((n) => !(firstCollect && n.kind === "pending"))} locale={profile.locale} t={t} />}
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {firstCollect && (
        <>
          <p className="notice first-collect" role="status"><span className="spinner" aria-hidden="true" />
            <span>{t("week.pending")}</span></p>
          {page === null ? <HomeSkeleton t={t} /> : <ListSkeleton t={t} />}
        </>
      )}
      {!error && !firstCollect && (weeks === null || (weekStart && week === null)) && (page === null ? <HomeSkeleton t={t} /> : <ListSkeleton t={t} />)}
      {marks.error && <p className="notice notice-error" role="alert">{t(`error.${marks.error}`)}</p>}
      {marks.undo && (
        <p className="notice undo" role="status">
          <span>{t("mark.hidden")}</span>
          <button type="button" className="button button-quiet" onClick={() => void marks.undoHide()}>{t("mark.undo")}</button>
        </p>
      )}
      {choiceError && <p className="notice notice-error" role="alert">{t(`error.${choiceError}`)}</p>}
      {shownWeek && !firstCollect && category === null && total === 0 && (
        hidden > 0 ? <p>{t("week.belowMinimum", { min: shownWeek.minDiscount })}</p>
          : firstCollect ? null : <p>{t("week.empty")}</p>
      )}
      {shownWeek && category !== null && (
        <ListView key={category} past={archived} list={list} category={category} show={page === "all" ? (show ?? "all") : null}
          onShow={(next) => go({ name: "week", weekStart: requested, category: "all", show: next === "all" ? null : next, game: null })} week={shownWeek} query={listQuery} locale={profile.locale}
          country={profile.country} weekTags={weekTags} onTagsWanted={() => setTagsWanted(true)}
          t={t} selected={game} preview={preview} discount={discount} offline={offline} api={props.deps.api} weekSaved={savedAt !== null}
          onQuery={setListQuery} onOpen={open} />
      )}
      {shownWeek && category === null && total! > 0 && (
        <Home week={shownLeads!} weekStart={requested} locale={profile.locale} t={t} selected={game} onOpen={open} />
      )}
      </div>
      </div>
      {live.stale && !live.dismissed && (
        <LiveBanner t={t} otherDevice={live.fromOtherDevice} onDismiss={live.dismiss}
          onRefresh={() => { live.clear(); reloadAll(); }} />
      )}
      {sheetGame && <GameSheet game={sheetGame} locale={profile.locale} t={t} modal={modal} onClose={close} api={props.deps.api} offline={offline} />}
    </div>
    </LiveContext.Provider>
    </MarksProvider>
  );
}
