import { CATEGORIES, type Category } from "../data/categories.ts";
import type { Translate } from "../i18n/index.ts";
import { Link } from "./Link.tsx";

/** L'accueil de la semaine et ses catégories : de vrais liens, chacun avec son adresse. */
export function CategoryTabs({ weekStart, current, t }:
  { weekStart: string | null; current: Category | null; t: Translate }) {
  return (
    <nav className="tabs" aria-label={t("tabs.label")}>
      {[null, ...CATEGORIES].map((category) => (
        <Link key={category ?? "home"} to={{ name: "week", weekStart, category, game: null }}
          aria-current={category === current ? "page" : undefined}>
          {category === null ? t("tabs.home") : t(`category.${category}`)}
        </Link>
      ))}
    </nav>
  );
}
