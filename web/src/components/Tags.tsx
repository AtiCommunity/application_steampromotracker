import { useState } from "react";
import type { Translate } from "../i18n/index.ts";

/** Étiquettes montrées dans une liste : les plus votées, qui disent le genre du jeu. */
export const LIST_TAGS = 5;
/** Le grand jeu de l'accueil a la place d'en montrer davantage. */
export const FEATURE_TAGS = 8;
/** Étiquettes « populaires » montrées d'abord sur la fiche, comme la boutique Steam ; le « + » montre les autres. */
export const POPULAR_TAGS = 5;

/** Les étiquettes de la boutique d'un jeu, les plus votées d'abord ; rien quand il n'en a pas. */
export function Tags({ tags, t, limit, expandable = false }: {
  tags: readonly string[]; t: Translate; limit?: number;
  /** Sur la fiche : n'en montre que les populaires, avec un « + » pour voir les autres. */
  expandable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (tags.length === 0) return null;
  const folded = expandable && !open && tags.length > POPULAR_TAGS;
  const shown = folded ? tags.slice(0, POPULAR_TAGS) : tags.slice(0, limit);
  return (
    <ul className="tags" aria-label={t("game.tags")}>
      {shown.map((tag) => <li key={tag}>{tag}</li>)}
      {expandable && tags.length > POPULAR_TAGS && (
        <li className="tags-toggle">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
            aria-label={t(open ? "game.tagsLess" : "game.tagsMore")}>{open ? "−" : "+"}</button>
        </li>
      )}
    </ul>
  );
}
