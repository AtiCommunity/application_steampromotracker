import { useState } from "react";
import type { Locale, WeekResponse } from "../../../../server/src/api.ts";
import { GameDetails } from "../../components/GameDetails.tsx";
import type { Discount } from "../../components/DiscountFilter.tsx";
import { GameRow, type RowVariant } from "../../components/GameRow.tsx";
import { Toolbar } from "../../components/Toolbar.tsx";
import { categoryGames, rankedFromKept, type ListCategory } from "../../data/categories.ts";
import { canSortByPrice, DEFAULT_QUERY, viewGames, type GameQuery } from "../../data/view-games.ts";
import type { Translate } from "../../i18n/index.ts";

const VARIANTS: Record<ListCategory, RowVariant> = {
  forYou: "plain", topRated: "rating", discounts: "discount", news: "plain", gifts: "plain",
};

const EMPTY = { news: "category.noNews", gifts: "category.noGifts" } as const;

/** La liste détaillée d'une catégorie. Montée à neuf par catégorie : recherche et filtres repartent à zéro. */
export function CategoryView({ week, category, locale, t, selected, preview, discount, onOpen }: {
  week: WeekResponse; category: ListCategory; locale: Locale; t: Translate; selected: number | null;
  discount: Discount;
  /** Grand écran : un aperçu reste à côté de la liste. */
  preview: boolean;
  onOpen(appid: number): void;
}) {
  const [query, setQuery] = useState<GameQuery>(DEFAULT_QUERY);
  const games = categoryGames(week, category);
  const priceSort = canSortByPrice(games);
  if (!priceSort && query.sort === "price") setQuery({ ...query, sort: "recommended" });
  const shown = viewGames(games, query);
  // L'aperçu suit le jeu choisi tant qu'il est dans la liste affichée, sinon le premier.
  const looked = preview ? shown.find((g) => g.appid === selected) ?? shown[0] : undefined;
  const current = preview ? looked?.appid : selected;
  const ranking = category === "topRated" || category === "discounts";
  const note = ranking && games.length > 0 && rankedFromKept(week) && <p className="muted">{t("category.fromKept")}</p>;
  const noTaste = category === "forYou" && week.taste === false && <p className="muted">{t("category.noTaste")}</p>;
  const hides = week.hidden > 0 && <p className="muted">{t("filters.discountHides")}</p>;

  let body;
  if (week.games.length === 0 && category !== "gifts") {
    body = <p>{t("week.belowMinimum", { min: week.minDiscount })}</p>;
  } else if (games.length === 0) {
    body = <><p>{t(category === "news" || category === "gifts" ? EMPTY[category] : "category.empty")}</p>{hides}</>;
  } else if (shown.length === 0) {
    body = (
      <>
        <p>{t("filters.none")}</p>
        {hides}
        <button type="button" className="button button-quiet" onClick={() => setQuery(DEFAULT_QUERY)}>
          {t("filters.clear")}
        </button>
      </>
    );
  } else {
    body = (
      <div className={looked ? "split" : undefined}>
        <ul className="rows">
          {shown.map((item) => (
            <GameRow key={item.appid} game={item} variant={VARIANTS[category]}
              // La place dans le classement, pas dans la liste cherchée ou retriée.
              position={category === "topRated" ? games.indexOf(item) + 1 : undefined}
              locale={locale} t={t} selected={item.appid === current} onOpen={onOpen} />
          ))}
        </ul>
        {looked && (
          <aside className="preview" aria-label={t("preview.label")}>
            <GameDetails game={looked} locale={locale} t={t} headingId="preview-title" />
          </aside>
        )}
      </div>
    );
  }
  // La même barre dans tous les cas : le filtre garde sa place, et le clavier avec lui.
  return (
    <>
      {note}
      {noTaste}
      <Toolbar query={query} priceSort={priceSort} showOnlyNew={category !== "news"} discount={discount}
        discountOnly={games.length === 0} t={t} onChange={setQuery} />
      {body}
    </>
  );
}
