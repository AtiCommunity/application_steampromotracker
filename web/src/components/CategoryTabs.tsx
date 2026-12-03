import { useEffect, useRef } from "react";
import type { Category } from "../data/categories.ts";
import type { Translate } from "../i18n/index.ts";
import { Link } from "./Link.tsx";

/** L'accueil de la semaine et « Tout » : de vrais liens. Les autres rubriques s'ouvrent par « Tout voir ». */
const TABS: (Category | null)[] = [null, "all"];

export function CategoryTabs({ weekStart, current, t }:
  { weekStart: string | null; current: Category | null; t: Translate }) {
  const row = useRef<HTMLElement>(null);
  // Sur un écran étroit, la rangée défile jusqu'à l'onglet ouvert, sans faire défiler la page.
  useEffect(() => {
    const box = row.current;
    const open = box?.querySelector('[aria-current="page"]');
    if (!box || !open) return;
    const outer = box.getBoundingClientRect();
    const inner = open.getBoundingClientRect();
    if (inner.left < outer.left) box.scrollLeft += inner.left - outer.left;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
  }, [current]);

  return (
    <nav ref={row} className="tabs" aria-label={t("tabs.label")}>
      {TABS.map((category) => (
        <Link key={category ?? "home"} to={{ name: "week", weekStart, category, game: null }}
          aria-current={category === current ? "page" : undefined}>
          {category === null ? t("tabs.home") : t(`category.${category}`)}
        </Link>
      ))}
    </nav>
  );
}
