import type { Translate } from "../i18n/index.ts";

/** Les étiquettes de la boutique d'un jeu, les plus votées d'abord ; rien quand il n'en a pas. */
export function Tags({ tags, t }: { tags: readonly string[]; t: Translate }) {
  if (tags.length === 0) return null;
  return (
    <ul className="tags" aria-label={t("game.tags")}>
      {tags.map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}
