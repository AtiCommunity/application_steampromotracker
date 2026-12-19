import { useEffect, useRef, useState } from "react";
import type { Country, Game, ListCategory, ListDirection, ListSort, Locale, WeekResponse } from "../../../../server/src/api.ts";
import type { Api } from "../../api/client.ts";
import { Alphabet } from "../../components/Alphabet.tsx";
import type { Discount } from "../../components/DiscountFilter.tsx";
import { FilterPanel, activeFilters } from "../../components/FilterPanel.tsx";
import { FilterSheet } from "../../components/FilterSheet.tsx";
import { GameDetails } from "../../components/GameDetails.tsx";
import { GameRow, type RowVariant } from "../../components/GameRow.tsx";
import { Pagination } from "../../components/Pagination.tsx";
import { SHOWS, WISHLIST_EMPTY, type Show } from "../../data/categories.ts";
import { ListSkeleton } from "../../components/Skeleton.tsx";
import { NATURAL_DIRECTION, PAGE_SIZE, startQuery, type ListQuery, type ListState } from "../../data/useList.ts";
import type { WeekTags } from "../../data/useWeekTags.ts";
import { currencySymbol, formatDate } from "../../format.ts";
import type { Translate } from "../../i18n/index.ts";
import { useMediaQuery } from "../../useMediaQuery.ts";

const SORTS: ListSort[] = ["discount", "price", "reviews", "remaining", "added", "name"];
const VARIANTS: Record<ListCategory, RowVariant> = {
  forYou: "plain", topRated: "rating", discounts: "discount", news: "plain", ending: "plain", gifts: "plain", all: "plain", followed: "plain", wishlist: "plain",
};
/** Ce qu'un visiteur peut trier et afficher : rien qui demande un compte. */
const VISITOR_SORTS: ListSort[] = ["discount", "price", "reviews", "remaining", "added", "name"];
const VISITOR_SHOWS = ["news", "ending", "discounts"] as const;
const EMPTY = { news: "category.noNews", ending: "category.noEnding", gifts: "category.noGifts", followed: "category.noFollowed" } as const;

/** Une catégorie : recherche, tri et remise sont appliqués par le serveur ; la liste se lit page par page. */
export function ListView({ past, list, category, show, onShow, week, query, locale, country, weekTags, onTagsWanted, t, selected, preview, discount, offline, api, weekSaved, visitor, onQuery, onOpen }: {
  /** Semaine passée : pas de tri par goûts (le classement n'est gardé que pour la semaine en cours). */
  past?: boolean;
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
  const shown = list.savedAt !== null || offline ? startQuery(category) : query;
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

  // Sans réponse du navigateur, la barre latérale s'applique : la feuille du bas est réservée aux écrans étroits.
  const wide = !useMediaQuery("(max-width: 899.98px)");
  const [open, setOpen] = useState(false);
  const search = (
    <input type="search" aria-label={t("filters.search")} placeholder={t("filters.search")} value={shown.search}
      disabled={frozen} onChange={(e) => onQuery({ ...query, search: e.target.value })} />
  );
  // Un tri fixe partout ; seules les rubriques personnelles (Pour vous, À offrir…) ont en plus leur propre ordre.
  const sorts = category !== "all" && shown.sort === "recommended" ? ["recommended" as const, ...VISITOR_SORTS] : (visitor || past ? VISITOR_SORTS : SORTS);
  const panel = (
    <FilterPanel query={shown} show={show} shows={["all", ...(visitor ? VISITOR_SHOWS : SHOWS)]} sorts={sorts} discount={discount}
      currency={currencySymbol(country, locale)} tags={weekTags} disabled={frozen} t={t} onQuery={onQuery} onShow={onShow} onTagsWanted={onTagsWanted} />
  );

  return (
    <>
      {category === "forYou" && !week.taste && <p className="muted">{t("category.noTaste")}</p>}
      <div className={wide ? "filters-layout" : undefined}>
        {wide && (
          <aside className="filters-aside">
            {search}
            {panel}
          </aside>
        )}
        <div ref={top} className="filters-main">
          {!wide && <div className="toolbar" role="group" aria-label={t("filters.label")}>
            {search}
            <button type="button" className="button button-quiet" disabled={frozen} aria-expanded={open} onClick={() => setOpen(true)}>
              {t("filters.open", { count: activeFilters(shown, show) })}
            </button>
          </div>}
          {!wide && open && !frozen && <FilterSheet total={list.total} t={t} onClose={() => setOpen(false)}>{panel}</FilterSheet>}
      <Alphabet letter={shown.letter} disabled={frozen} t={t} onPick={(letter) => onQuery({ ...query, letter })} />
      {list.savedAt && !weekSaved && <p className="muted">{t("list.saved", { date: formatDate(list.savedAt, locale) })}</p>}
      {unavailable && <p className="notice">{t("list.offline")}</p>}
      {list.total !== null && <p className="muted">{t("all.count", { total: list.total.toLocaleString(locale) })}</p>}
      {list.error && <p className="notice notice-error" role="alert">{t(`error.${list.error}`)}</p>}
      {list.loading && list.games.length === 0 && <ListSkeleton t={t} />}
      {nothing && (
        <>
          <p>{t(query.search !== "" ? "all.empty"
            : category === "wishlist" ? WISHLIST_EMPTY[week.wishlistState]
            : category === "news" || category === "ending" || category === "gifts" || category === "followed" ? EMPTY[category]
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
        </div>
      </div>
    </>
  );
}
