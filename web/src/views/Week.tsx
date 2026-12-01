import { useCallback, useEffect, useState } from "react";
import type { Profile } from "../../../server/src/api.ts";
import type { ClientError } from "../api/client.ts";
import { DiscountFilter, type Discount } from "../components/DiscountFilter.tsx";
import { CategoryTabs } from "../components/CategoryTabs.tsx";
import { GameSheet } from "../components/GameSheet.tsx";
import { Notices } from "../components/Notices.tsx";
import type { Category } from "../data/categories.ts";
import { weekNotices } from "../data/notices.ts";
import { DEFAULT_ALL_QUERY, useAll, type AllQuery } from "../data/useAll.ts";
import { useWeek } from "../data/useWeek.ts";
import { formatDate, formatWeek } from "../format.ts";
import { closeGame, go } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import type { ViewProps } from "./types.ts";
import { AllView } from "./week/AllView.tsx";
import { CategoryView } from "./week/CategoryView.tsx";
import { Home } from "./week/Home.tsx";

export function Week({ weekStart: requested, category, game, ...props }:
  ViewProps & { weekStart: string | null; category: Category | null; game: number | null }) {
  const { profile, t, deps, offline, onProfile, onExpired } = props;
  const { weeks, weekStart, week, refresh, reload } = useWeek(requested, props);
  const [refreshing, setRefreshing] = useState(false);

  const data = weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data : null;
  const shownWeek = week?.kind === "fresh" || week?.kind === "saved" ? week.data : null;
  const games = shownWeek?.games ?? null;
  // Une copie gardée sur l'appareil avant ce filtre n'a pas « hidden ».
  const hidden = shownWeek?.hidden ?? 0;
  const savedAt = week?.kind === "saved" ? week.savedAt : weeks?.kind === "saved" ? weeks.savedAt : null;
  const error = week?.kind === "missing" ? week.error : weeks?.kind === "missing" && !games ? weeks.error : null;

  const wide = useMediaQuery("(min-width: 700px)");
  const modal = !wide;
  // « Tout » : recherche et tri repartent à zéro d'une catégorie ou d'une semaine à l'autre.
  const [allQuery, setAllQuery] = useState<AllQuery>(DEFAULT_ALL_QUERY);
  useEffect(() => setAllQuery(DEFAULT_ALL_QUERY), [category, weekStart]);
  const applied = shownWeek?.minDiscount ?? profile.minDiscount;
  const all = useAll(category === "all" && shownWeek ? shownWeek.weekStart : null, allQuery, props, applied);
  const gifts = shownWeek?.gifts ?? [];
  const found = category === "gifts" ? gifts : category === "all" ? all.games : [];
  const selected = game === null ? null
    : games?.find((item) => item.appid === game) ?? found.find((item) => item.appid === game) ?? null;
  // Une adresse qui désigne un jeu absent de la semaine perd son paramètre.
  const unknown = game !== null && games !== null && selected === null && category !== "all"
    && (requested === null || ((week?.kind === "fresh" || week?.kind === "saved") && week.data.weekStart === requested));
  useEffect(() => {
    if (unknown) go({ name: "week", weekStart: requested, category, game: null }, { replace: true });
  }, [unknown, requested, category]);
  // Dans une catégorie, un grand écran montre le jeu à côté de la liste : pas de fiche par-dessus.
  const preview = useMediaQuery("(min-width: 1100px)") && category !== null;
  const sheetGame = preview ? null : selected;
  const close = useCallback(() => closeGame(), []);

  // Parcourir l'aperçu ne remplit pas l'historique.
  const open = (appid: number) =>
    go({ name: "week", weekStart: requested, category, game: appid }, { replace: preview });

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

  const tabs = <CategoryTabs weekStart={requested} current={category} t={t} />;

  return (
    <div className={sheetGame ? "week week-open" : "week"}>
      <div className="week-list" inert={sheetGame !== null && modal}>
      {/* Grand écran : les catégories forment une seconde barre, au-dessus du titre. */}
      {wide && <div className="tabs-bar">{tabs}</div>}
      <div className="page">
      <header className="view-header">
        <h1>{weekStart ? formatWeek(weekStart, profile.locale) : t("nav.week")}</h1>
        <button type="button" className="button button-quiet" onClick={() => void update()} disabled={refreshing}>
          {t("action.refresh")}
        </button>
      </header>
      {!wide && tabs}
      {savedAt && <p className="muted">{t("week.saved", { date: formatDate(savedAt, profile.locale) })}</p>}
      {data && <Notices notices={weekNotices(data, profile)} locale={profile.locale} t={t} />}
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {!error && (weeks === null || (weekStart && week === null)) && <p className="loading" role="status">{t("app.loading")}</p>}
      {choiceError && <p className="notice notice-error" role="alert">{t(`error.${choiceError}`)}</p>}
      {/* Sur l'accueil, le filtre est seul ; dans une catégorie, il est dans la barre de recherche. */}
      {shownWeek && category === null && (games!.length > 0 || hidden > 0) && (
        <div className="toolbar toolbar-single"><DiscountFilter discount={discount} t={t} /></div>
      )}
      {games?.length === 0 && (category === null || hidden === 0) && (
        hidden > 0 ? <p>{t("week.belowMinimum", { min: shownWeek!.minDiscount })}</p> : <p>{t("week.empty")}</p>
      )}
      {shownWeek && category !== null && category !== "all" && (games!.length > 0 || hidden > 0 || category === "gifts") && (
        <CategoryView key={category} week={shownWeek} category={category} locale={profile.locale} t={t}
          selected={game} preview={preview} discount={discount} onOpen={open} />
      )}
      {shownWeek && category === "all" && (
        <AllView all={all} query={allQuery} locale={profile.locale} t={t} selected={game} preview={preview}
          discount={discount} offline={offline} onQuery={setAllQuery} onOpen={open} />
      )}
      {games && games.length > 0 && shownWeek && category === null && (
        <Home week={shownWeek} weekStart={requested} locale={profile.locale} t={t} selected={game} onOpen={open} />
      )}
      </div>
      </div>
      {sheetGame && <GameSheet game={sheetGame} locale={profile.locale} t={t} modal={modal} onClose={close} />}
    </div>
  );
}
