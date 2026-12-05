import { useEffect, useRef } from "react";
import type { Country, Game, ListCategory, ListDirection, ListSort, Locale, WeekResponse } from "../../../../server/src/api.ts";
import type { Api } from "../../api/client.ts";
import { Alphabet } from "../../components/Alphabet.tsx";
import { DiscountFilter, type Discount } from "../../components/DiscountFilter.tsx";
import { GameDetails } from "../../components/GameDetails.tsx";
import { GameRow, type RowVariant } from "../../components/GameRow.tsx";
import { Pagination } from "../../components/Pagination.tsx";
import { PriceFilter } from "../../components/PriceFilter.tsx";
import { TagFilter } from "../../components/TagFilter.tsx";
import { SHOWS, WISHLIST_EMPTY, type Show } from "../../data/categories.ts";
import { DEFAULT_LIST_QUERY, NATURAL_DIRECTION, PAGE_SIZE, type ListQuery, type ListState } from "../../data/useList.ts";
import type { WeekTags } from "../../data/useWeekTags.ts";
import { currencySymbol, formatDate } from "../../format.ts";
import type { Translate } from "../../i18n/index.ts";

const SORTS: ListSort[] = ["recommended", "discount", "price", "reviews", "name"];
const VARIANTS: Record<ListCategory, RowVariant> = {
  forYou: "plain", topRated: "rating", discounts: "discount", news: "plain", gifts: "plain", all: "plain", followed: "plain", wishlist: "plain",
};
/** Ce qu'un visiteur peut trier et afficher : rien qui demande un compte. */
const VISITOR_SORTS: ListSort[] = ["discount", "price", "reviews", "name"];
const VISITOR_SHOWS = ["news", "discounts"] as const;
const EMPTY = { news: "category.noNews", gifts: "category.noGifts", followed: "category.noFollowed" } as const;

/** Une catégorie : recherche, tri et remise sont appliqués par le serveur ; la liste se lit page par page. */
export function ListView({ list, category, show, onShow, week, query, locale, country, weekTags, onTagsWanted, t, selected, preview, discount, offline, api, weekSaved, visitor, onQuery, onOpen }: {
  /** Dans « Tout » : le sous-ensemble choisi (« all » pour tous les jeux) ; nul ailleurs. */
  show: Show | "all" | null;
  onShow(show: Show | "all"): void;
  list: ListState; category: ListCategory; week: WeekResponse; query: ListQuery; locale: Locale; t: Translate;
  /** Pays du compte : sa devise nomme le prix maximum. */
  country: Country;
  weekTags: WeekTags;
  /** La liste des étiquettes est demandée : première ouverture du bouton. */
  onTagsWanted(): void;
  selected: number | null;
  /** Nul pour un visiteur : la remise minimale est un réglage du compte. */
  discount: Discount | null;
  /** Grand écran : un aperçu reste à côté de la liste. */
  preview: boolean;
  offline: boolean;
  api: Api;
  /** La semaine affichée est déjà annoncée comme gardée sur l'appareil. */
  weekSaved: boolean;
  /** Sans compte : ni tri « Recommandé », ni sous-ensemble qui lit le compte. */
  visitor?: boolean;
  onQuery(query: ListQuery): void;
  onOpen(appid: number): void;
}) {
  // L'aperçu suit le jeu choisi tant qu'il est dans la liste affichée, sinon le premier.
  const looked: Game | undefined = preview ? list.games.find((g) => g.appid === selected) ?? list.games[0] : undefined;
  const current = preview ? looked?.appid : selected;
  // La copie gardée est celle de la liste sans recherche, dans l'ordre de la catégorie.
  const shown = list.savedAt !== null || offline ? DEFAULT_LIST_QUERY : query;
  const frozen = offline || list.savedAt !== null;
  const ranked = shown.sort === "recommended" && shown.search === "";
  const nothing = list.total === 0 && !list.error && !list.loading;
  const hides = week.hidden > 0;
  // Sans connexion ni copie gardée : rien à montrer, et le dire.
  const unavailable = offline && list.games.length === 0 && list.total === null;
  // Changer de page ramène en haut de la liste.
  const top = useRef<HTMLDivElement>(null);
  const turned = useRef(list.page);
  useEffect(() => {
    if (turned.current !== list.page) top.current?.scrollIntoView?.();
    turned.current = list.page;
  }, [list.page]);

  return (
    <>
      {category === "forYou" && !week.taste && <p className="muted">{t("category.noTaste")}</p>}
      <div ref={top} className="toolbar" role="group" aria-label={t("filters.label")}>
        <input type="search" aria-label={t("filters.search")} placeholder={t("filters.search")} value={shown.search}
          disabled={frozen} onChange={(e) => onQuery({ ...query, search: e.target.value })} />
        {show !== null && (
          <label className="toolbar-sort">
            <span>{t("filters.show")}</span>
            <select value={show} disabled={frozen} onChange={(e) => onShow(e.target.value as Show | "all")}>
              {(["all", ...(visitor ? VISITOR_SHOWS : SHOWS)] as const).map((s) => <option key={s} value={s}>{t(`filters.show.${s}`)}</option>)}
            </select>
          </label>
        )}
        <label className="toolbar-sort">
          <span>{t("filters.sort")}</span>
          <select value={shown.sort} disabled={frozen} onChange={(e) => {
            const sort = e.target.value as ListSort;
            onQuery({ ...query, sort, direction: NATURAL_DIRECTION[sort] });
          }}>
            {(visitor ? VISITOR_SORTS : SORTS).map((sort) => <option key={sort} value={sort}>{t(`filters.sort.${sort}`)}</option>)}
          </select>
        </label>
        <label className="toolbar-sort">
          <span>{t("filters.direction")}</span>
          <select value={shown.direction} disabled={frozen || shown.sort === "recommended"}
            onChange={(e) => onQuery({ ...query, direction: e.target.value as ListDirection })}>
            <option value="asc">{t("filters.direction.asc")}</option>
            <option value="desc">{t("filters.direction.desc")}</option>
          </select>
        </label>
        {discount && <DiscountFilter discount={discount} t={t} />}
        <TagFilter tags={weekTags.tags} selected={shown.tags} disabled={frozen} loading={weekTags.loading} error={weekTags.error}
          t={t} onOpen={onTagsWanted} onChange={(tags) => onQuery({ ...query, tags })} />
        <PriceFilter value={shown.maxPrice} currency={currencySymbol(country, locale)} disabled={frozen} t={t}
          onChange={(maxPrice) => onQuery({ ...query, maxPrice })} />
      </div>
      <Alphabet letter={shown.letter} disabled={frozen} t={t} onPick={(letter) => onQuery({ ...query, letter })} />
      {list.savedAt && !weekSaved && <p className="muted">{t("list.saved", { date: formatDate(list.savedAt, locale) })}</p>}
      {unavailable && <p className="notice">{t("list.offline")}</p>}
      {list.total !== null && <p className="muted">{t("all.count", { total: list.total.toLocaleString(locale) })}</p>}
      {list.error && <p className="notice notice-error" role="alert">{t(`error.${list.error}`)}</p>}
      {list.loading && list.games.length === 0 && <p className="loading" role="status">{t("app.loading")}</p>}
      {nothing && (
        <>
          <p>{t(query.search !== "" ? "all.empty"
            : category === "wishlist" ? WISHLIST_EMPTY[week.wishlistState]
            : category === "news" || category === "gifts" || category === "followed" ? EMPTY[category]
            : week.total === 0 && hides ? "week.belowMinimum" : "category.empty", { min: week.minDiscount })}</p>
          {hides && category !== "gifts" && <p className="muted">{t("filters.discountHides")}</p>}
        </>
      )}
      {list.games.length > 0 && (
        <div className={looked ? "split" : undefined}>
          <div className="list-column">
          <ul className="rows">
            {list.games.map((item, index) => (
              <GameRow key={item.appid} game={item} variant={VARIANTS[category]}
                // La place dans le classement (comptée depuis la première page), pas dans une liste cherchée ou retriée.
                position={category === "topRated" && ranked ? (list.page - 1) * PAGE_SIZE + index + 1 : undefined}
                locale={locale} t={t} selected={item.appid === current} onOpen={onOpen} />
            ))}
          </ul>
          <Pagination page={list.page} pages={list.pages} busy={list.loading} t={t} onGo={list.goTo} />
          </div>
          {looked && (
            <aside className="preview" aria-label={t("preview.label")}>
              <GameDetails game={looked} locale={locale} t={t} headingId="preview-title" api={api} offline={offline} />
            </aside>
          )}
        </div>
      )}
    </>
  );
}
