import { useCallback, useEffect, useState } from "react";
import { CategoryTabs } from "../components/CategoryTabs.tsx";
import { GameSheet } from "../components/GameSheet.tsx";
import { GameTile } from "../components/GameTile.tsx";
import { Notices } from "../components/Notices.tsx";
import { Toolbar } from "../components/Toolbar.tsx";
import type { Category } from "../data/categories.ts";
import { weekNotices } from "../data/notices.ts";
import { useWeek } from "../data/useWeek.ts";
import { canSortByPrice, DEFAULT_QUERY, viewGames, type GameQuery } from "../data/view-games.ts";
import { formatDate, formatWeek } from "../format.ts";
import { closeGame, go } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import type { ViewProps } from "./types.ts";

export function Week({ weekStart: requested, category, game, ...props }:
  ViewProps & { weekStart: string | null; category: Category | null; game: number | null }) {
  const { profile, t } = props;
  const { weeks, weekStart, week, refresh } = useWeek(requested, props);
  const [query, setQuery] = useState<GameQuery>(DEFAULT_QUERY);
  const [refreshing, setRefreshing] = useState(false);

  const data = weeks?.kind === "fresh" || weeks?.kind === "saved" ? weeks.data : null;
  const games = week?.kind === "fresh" || week?.kind === "saved" ? week.data.games : null;
  const priceSort = canSortByPrice(games ?? []);
  if (games && !priceSort && query.sort === "price") setQuery({ ...query, sort: "recommended" });
  const shown = games ? viewGames(games, query) : [];
  const savedAt = week?.kind === "saved" ? week.savedAt : weeks?.kind === "saved" ? weeks.savedAt : null;
  const error = week?.kind === "missing" ? week.error : weeks?.kind === "missing" && !games ? weeks.error : null;

  const modal = !useMediaQuery("(min-width: 700px)");
  const selected = game === null ? null : games?.find((item) => item.appid === game) ?? null;
  // Une adresse qui désigne un jeu absent de la semaine perd son paramètre.
  const unknown = game !== null && games !== null && selected === null
    && (requested === null || ((week?.kind === "fresh" || week?.kind === "saved") && week.data.weekStart === requested));
  useEffect(() => {
    if (unknown) go({ name: "week", weekStart: requested, category, game: null }, { replace: true });
  }, [unknown, requested, category]);
  const close = useCallback(() => closeGame(), []);

  async function update() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <div className={selected ? "week week-open" : "week"}>
      <div className="week-list" inert={selected !== null && modal}>
      <header className="view-header">
        <h1>{weekStart ? formatWeek(weekStart, profile.locale) : t("nav.week")}</h1>
        <button type="button" className="button button-quiet" onClick={() => void update()} disabled={refreshing}>
          {t("action.refresh")}
        </button>
      </header>
      <CategoryTabs weekStart={requested} current={category} t={t} />
      {savedAt && <p className="muted">{t("week.saved", { date: formatDate(savedAt, profile.locale) })}</p>}
      {data && <Notices notices={weekNotices(data, profile)} locale={profile.locale} t={t} />}
      {error && <p className="notice notice-error" role="alert">{t(`error.${error}`)}</p>}
      {!error && (weeks === null || (weekStart && week === null)) && <p className="loading" role="status">{t("app.loading")}</p>}
      {games?.length === 0 && <p>{t("week.empty")}</p>}
      {games && games.length > 0 && (
        <>
          <Toolbar query={query} priceSort={priceSort} t={t} onChange={setQuery} />
          {shown.length === 0 ? (
            <>
              <p>{t("filters.none")}</p>
              <button type="button" className="button button-quiet" onClick={() => setQuery(DEFAULT_QUERY)}>
                {t("filters.clear")}
              </button>
            </>
          ) : (
            <ul className="grid">
              {shown.map((item) => (
                <GameTile key={item.appid} game={item} locale={profile.locale} t={t} selected={item.appid === game}
                  onOpen={(appid) => go({ name: "week", weekStart: requested, category, game: appid })} />
              ))}
            </ul>
          )}
        </>
      )}
      </div>
      {selected && <GameSheet game={selected} locale={profile.locale} t={t} modal={modal} onClose={close} />}
    </div>
  );
}
