import type { AllSort, Locale } from "../../../../server/src/api.ts";
import { DiscountFilter, type Discount } from "../../components/DiscountFilter.tsx";
import { GameDetails } from "../../components/GameDetails.tsx";
import { GameRow } from "../../components/GameRow.tsx";
import type { AllQuery, AllState } from "../../data/useAll.ts";
import type { Translate } from "../../i18n/index.ts";

const SORTS: AllSort[] = ["discount", "price", "reviews", "name"];

/** « Tout » : recherche, tri et remise sont appliqués par le serveur ; la liste se prolonge page par page. */
export function AllView({ all, query, locale, t, selected, preview, discount, offline, onQuery, onOpen }: {
  all: AllState; query: AllQuery; locale: Locale; t: Translate; selected: number | null; discount: Discount;
  /** Grand écran : un aperçu reste à côté de la liste. */
  preview: boolean;
  offline: boolean;
  onQuery(query: AllQuery): void;
  onOpen(appid: number): void;
}) {
  // L'aperçu suit le jeu choisi tant qu'il est dans la liste affichée, sinon le premier.
  const looked = preview ? all.games.find((g) => g.appid === selected) ?? all.games[0] : undefined;
  const current = preview ? looked?.appid : selected;

  if (offline) return <p className="notice">{t("all.offline")}</p>;
  return (
    <>
      <div className="toolbar" role="group" aria-label={t("filters.label")}>
        <input type="search" aria-label={t("filters.search")} placeholder={t("filters.search")} value={query.search}
          onChange={(e) => onQuery({ ...query, search: e.target.value })} />
        <label className="toolbar-sort">
          <span>{t("filters.sort")}</span>
          <select value={query.sort} onChange={(e) => onQuery({ ...query, sort: e.target.value as AllSort })}>
            {SORTS.map((sort) => <option key={sort} value={sort}>{t(`filters.sort.${sort}`)}</option>)}
          </select>
        </label>
        <DiscountFilter discount={discount} t={t} />
      </div>
      {all.total !== null && <p className="muted">{t("all.count", { total: all.total.toLocaleString(locale) })}</p>}
      {all.error && <p className="notice notice-error" role="alert">{t(`error.${all.error}`)}</p>}
      {all.loading && all.games.length === 0 && <p className="loading" role="status">{t("app.loading")}</p>}
      {all.total === 0 && !all.error && <p>{t("all.empty")}</p>}
      {all.games.length > 0 && (
        <div className={looked ? "split" : undefined}>
          <ul className="rows">
            {all.games.map((item) => (
              <GameRow key={item.appid} game={item} variant="plain" locale={locale} t={t}
                selected={item.appid === current} onOpen={onOpen} />
            ))}
          </ul>
          {looked && (
            <aside className="preview" aria-label={t("preview.label")}>
              <GameDetails game={looked} locale={locale} t={t} headingId="preview-title" />
            </aside>
          )}
        </div>
      )}
      {all.hasMore && (
        <button type="button" className="button button-quiet all-more" onClick={all.more} disabled={all.loading}>
          {t("all.more")}
        </button>
      )}
    </>
  );
}
