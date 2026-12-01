import type { GameQuery } from "../data/view-games.ts";
import type { Translate } from "../i18n/index.ts";

export function Toolbar({ query, priceSort, showOnlyNew = true, t, onChange }: {
  query: GameQuery; priceSort: boolean; showOnlyNew?: boolean; t: Translate; onChange(query: GameQuery): void;
}) {
  const sorts = (["recommended", "discount", "price", "reviews"] as const).filter((s) => priceSort || s !== "price");
  return (
    <div className="toolbar" role="group" aria-label={t("filters.label")}>
      <input type="search" aria-label={t("filters.search")} placeholder={t("filters.search")} value={query.search}
        onChange={(e) => onChange({ ...query, search: e.target.value })} />
      <label className="toolbar-sort">
        <span>{t("filters.sort")}</span>
        <select value={query.sort} onChange={(e) => onChange({ ...query, sort: e.target.value as GameQuery["sort"] })}>
          {sorts.map((sort) => <option key={sort} value={sort}>{t(`filters.sort.${sort}`)}</option>)}
        </select>
      </label>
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
  );
}
