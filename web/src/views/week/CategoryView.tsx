import { useState } from "react";
import type { Locale, WeekResponse } from "../../../../server/src/api.ts";
import { GameRow, type RowVariant } from "../../components/GameRow.tsx";
import { Toolbar } from "../../components/Toolbar.tsx";
import { categoryGames, rankedFromKept, type Category } from "../../data/categories.ts";
import { canSortByPrice, DEFAULT_QUERY, viewGames, type GameQuery } from "../../data/view-games.ts";
import type { Translate } from "../../i18n/index.ts";

const VARIANTS: Record<Category, RowVariant> = {
  forYou: "plain", topRated: "rating", discounts: "discount", news: "plain",
};

/** La liste détaillée d'une catégorie. Montée à neuf par catégorie : recherche et filtres repartent à zéro. */
export function CategoryView({ week, category, locale, t, selected, onOpen }: {
  week: WeekResponse; category: Category; locale: Locale; t: Translate; selected: number | null;
  onOpen(appid: number): void;
}) {
  const [query, setQuery] = useState<GameQuery>(DEFAULT_QUERY);
  const games = categoryGames(week, category);
  const priceSort = canSortByPrice(games);
  if (!priceSort && query.sort === "price") setQuery({ ...query, sort: "recommended" });
  const shown = viewGames(games, query);
  const ranking = category === "topRated" || category === "discounts";
  const note = ranking && rankedFromKept(week) && <p className="muted">{t("category.fromKept")}</p>;

  if (games.length === 0) {
    return <>{note}<p>{t(category === "news" ? "category.noNews" : "category.empty")}</p></>;
  }
  return (
    <>
      {note}
      <Toolbar query={query} priceSort={priceSort} showOnlyNew={category !== "news"} t={t} onChange={setQuery} />
      {shown.length === 0 ? (
        <>
          <p>{t("filters.none")}</p>
          <button type="button" className="button button-quiet" onClick={() => setQuery(DEFAULT_QUERY)}>
            {t("filters.clear")}
          </button>
        </>
      ) : (
        <ul className="rows">
          {shown.map((item, index) => (
            <GameRow key={item.appid} game={item} variant={VARIANTS[category]}
              position={category === "topRated" ? index + 1 : undefined}
              locale={locale} t={t} selected={item.appid === selected} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </>
  );
}
