import type { Translate } from "../i18n/index.ts";

/** Étiquettes montrées dans une liste : les plus votées, qui disent le genre du jeu. La fiche les montre toutes. */
export const LIST_TAGS = 5;

/** Les étiquettes de la boutique d'un jeu, les plus votées d'abord ; rien quand il n'en a pas. */
export function Tags({ tags, t, limit }: { tags: readonly string[]; t: Translate; limit?: number }) {
  if (tags.length === 0) return null;
  return (
    <ul className="tags" aria-label={t("game.tags")}>
      {tags.slice(0, limit).map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}
