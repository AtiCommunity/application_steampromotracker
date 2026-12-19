import { useEffect, type ReactNode } from "react";
import type { ListSort } from "../../../server/src/api.ts";
import type { Show } from "../data/categories.ts";
import { NATURAL_DIRECTION, type ListQuery } from "../data/useList.ts";
import type { WeekTags } from "../data/useWeekTags.ts";
import type { Translate } from "../i18n/index.ts";
import { STEPS, type Discount } from "./DiscountFilter.tsx";
import { PriceFilter } from "./PriceFilter.tsx";
import { TagPicker } from "./TagPicker.tsx";

/** Ce qui s'affiche sur le bouton « Filtres » : Afficher, étiquettes et prix. La remise est un réglage du compte, la lettre a sa rangée. */
export function activeFilters(query: ListQuery, show: Show | "all" | null): number {
  return (show !== null && show !== "all" ? 1 : 0) + query.tags.length + (query.maxPrice === null ? 0 : 1);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="filter-section" open>
      <summary>{title}</summary>
      <div className="filter-body">{children}</div>
    </details>
  );
}

/** Les filtres d'une liste, par sections repliables : en barre latérale sur grand écran, dans une feuille sur téléphone. */
export function FilterPanel({ query, show, shows, sorts, discount, currency, tags, disabled, t, onQuery, onShow, onTagsWanted }: {
  query: ListQuery;
  /** Nul hors de « Tout » : pas de section Afficher. */
  show: Show | "all" | null;
  shows: readonly (Show | "all")[];
  sorts: ListSort[];
  /** Nul pour un visiteur : la remise minimale est un réglage du compte. */
  discount: Discount | null;
  currency: string;
  tags: WeekTags;
  /** Hors connexion, ou liste figée. */
  disabled: boolean;
  t: Translate;
  onQuery(query: ListQuery): void;
  onShow(show: Show | "all"): void;
  /** La liste des étiquettes se lit quand le panneau apparaît. */
  onTagsWanted(): void;
}) {
  useEffect(() => { onTagsWanted(); }, [onTagsWanted]);
  // Une valeur d'avant les paliers (65, par exemple) reste proposée.
  const steps = discount ? [...new Set([...STEPS, discount.value])].sort((a, b) => a - b) : [];
  const clear = () => {
    if (show !== null) onShow("all");
    onQuery({ ...query, tags: [], maxPrice: null });
  };
  return (
    <div className="filter-panel">
      {show !== null && (
        <Section title={t("filters.show")}>
          <div className="filter-choices">
            {shows.map((s) => (
              <button key={s} type="button" className="button button-quiet" aria-pressed={s === show} disabled={disabled} onClick={() => onShow(s)}>
                {t(`filters.show.${s}`)}
              </button>
            ))}
          </div>
        </Section>
      )}
      <Section title={t("filters.sort")}>
        <select aria-label={t("filters.sort")} value={query.sort} disabled={disabled}
          onChange={(e) => { const sort = e.target.value as ListSort; onQuery({ ...query, sort, direction: NATURAL_DIRECTION[sort] }); }}>
          {sorts.map((sort) => <option key={sort} value={sort}>{t(`filters.sort.${sort}`)}</option>)}
        </select>
        <div className="filter-choices filter-choices-2" role="group" aria-label={t("filters.direction")}>
          {(["asc", "desc"] as const).map((d) => (
            <button key={d} type="button" className="button button-quiet" aria-pressed={query.direction === d}
              disabled={disabled || query.sort === "recommended"} onClick={() => onQuery({ ...query, direction: d })}>
              {t(`filters.direction.${d}`)}
            </button>
          ))}
        </div>
      </Section>
      {discount && (
        <Section title={t("filters.section.discount")}>
          <div className="filter-choices filter-choices-3">
            {/* Pas « disabled » pendant l'attente : le clavier garderait sa place. */}
            {steps.map((min) => (
              <button key={min} type="button" className="button button-quiet" aria-pressed={min === discount.value} aria-disabled={discount.busy}
                aria-label={t("filters.discountFrom", { min })} disabled={disabled || discount.disabled}
                onClick={() => { if (!discount.busy) discount.onChange(min); }}>
                {t("filters.discountChip", { min })}
              </button>
            ))}
          </div>
        </Section>
      )}
      <Section title={t("filters.maxPrice", { currency })}>
        <PriceFilter bare value={query.maxPrice} currency={currency} disabled={disabled} t={t} onChange={(maxPrice) => onQuery({ ...query, maxPrice })} />
      </Section>
      <Section title={t("filters.section.tags")}>
        <TagPicker tags={tags.tags} selected={query.tags} disabled={disabled} loading={tags.loading} error={tags.error} t={t}
          onChange={(ids) => onQuery({ ...query, tags: ids })} />
      </Section>
      <button type="button" className="button button-quiet filter-clear" disabled={disabled} onClick={clear}>{t("filters.clear")}</button>
    </div>
  );
}
