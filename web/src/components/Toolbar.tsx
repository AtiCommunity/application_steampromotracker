import type { GameQuery } from "../data/view-games.ts";
import { DiscountFilter, type Discount } from "./DiscountFilter.tsx";
import type { Translate } from "../i18n/index.ts";

/** `discountOnly` : une liste sans jeu n'a rien à chercher ni à trier, mais la remise peut être baissée. */
export function Toolbar({ query, priceSort, showOnlyNew = true, discount, discountOnly = false, t, onChange }: {
  query: GameQuery; priceSort: boolean; showOnlyNew?: boolean; discount: Discount; discountOnly?: boolean;
  t: Translate; onChange(query: GameQuery): void;
}) {
  const sorts = (["recommended", "discount", "price", "reviews"] as const).filter((s) => priceSort || s !== "price");
  return (
    <div className={discountOnly ? "toolbar toolbar-single" : "toolbar"} role="group" aria-label={t("filters.label")}>
      {!discountOnly && <input type="search" aria-label={t("filters.search")} placeholder={t("filters.search")} value={query.search}
        onChange={(e) => onChange({ ...query, search: e.target.value })} />}
      {!discountOnly && (
        <label className="toolbar-sort">
          <span>{t("filters.sort")}</span>
          <select value={query.sort} onChange={(e) => onChange({ ...query, sort: e.target.value as GameQuery["sort"] })}>
            {sorts.map((sort) => <option key={sort} value={sort}>{t(`filters.sort.${sort}`)}</option>)}
          </select>
        </label>
      )}
      <DiscountFilter discount={discount} t={t} />
      {!discountOnly && (
        <div className="toolbar-checks">
          {showOnlyNew && (
            <label className="check">
              <input type="checkbox" checked={query.onlyNew} onChange={(e) => onChange({ ...query, onlyNew: e.target.checked })} />
              {t("filters.onlyNew")}
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={query.hideEnded} onChange={(e) => onChange({ ...query, hideEnded: e.target.checked })} />
            {t("filters.hideEnded")}
          </label>
        </div>
      )}
    </div>
  );
}
