import { useCallback, useEffect, useState } from "react";
import { CategoryTabs } from "../components/CategoryTabs.tsx";
import { GameSheet } from "../components/GameSheet.tsx";
import { Link } from "../components/Link.tsx";
import { Notices } from "../components/Notices.tsx";
import type { Category } from "../data/categories.ts";
import { weekNotices } from "../data/notices.ts";
import { useWeek } from "../data/useWeek.ts";
import { formatDate, formatWeek } from "../format.ts";
import { closeGame, go } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import type { ViewProps } from "./types.ts";
import { CategoryView } from "./week/CategoryView.tsx";
import { Home } from "./week/Home.tsx";

export function Week({ weekStart: requested, category, game, ...props }:
  ViewProps & { weekStart: string | null; category: Category | null; game: number | null }) {
  const { profile, t } = props;
  const { weeks, weekStart, week, refresh } = useWeek(requested, props);
  const [refreshing, setRefreshing] = useState(false);

  const data = weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data : null;
  const shownWeek = week?.kind === "fresh" || week?.kind === "saved" ? week.data : null;
  const games = shownWeek?.games ?? null;
  const savedAt = week?.kind === "saved" ? week.savedAt : weeks?.kind === "saved" ? weeks.savedAt : null;
  const error = week?.kind === "missing" ? week.error : weeks?.kind === "missing" && !games ? weeks.error : null;

  const wide = useMediaQuery("(min-width: 700px)");
  const modal = !wide;
  const selected = game === null ? null : games?.find((item) => item.appid === game) ?? null;
  // Une adresse qui désigne un jeu absent de la semaine perd son paramètre.
  const unknown = game !== null && games !== null && selected === null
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
      {/* Une copie gardée sur l'appareil avant ce filtre n'a pas « hidden ». */}
      {games?.length === 0 && (shownWeek && shownWeek.hidden > 0 ? (
        <>
          <p>{t("week.belowMinimum", { min: shownWeek.minDiscount })}</p>
          <Link to={{ name: "settings" }} className="button button-quiet">{t("week.changeMinimum")}</Link>
        </>
      ) : <p>{t("week.empty")}</p>)}
      {games && games.length > 0 && shownWeek && category !== null && (
        <CategoryView key={category} week={shownWeek} category={category} locale={profile.locale} t={t}
          selected={game} preview={preview} onOpen={open} />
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
