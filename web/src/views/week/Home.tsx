import type { MouseEvent, ReactNode } from "react";
import type { Locale, WeekResponse } from "../../../../server/src/api.ts";
import { GameRow } from "../../components/GameRow.tsx";
import { GameTile } from "../../components/GameTile.tsx";
import { Link } from "../../components/Link.tsx";
import { categoryGames, rankedFromKept, type Category, type ListCategory } from "../../data/categories.ts";
import type { MessageKey, Translate } from "../../i18n/index.ts";

/** Nombre de jeux de chaque section ; les réductions pour petits écrans sont dans la feuille de style. */
const SECTIONS: { category: ListCategory; title: MessageKey; count: number }[] = [
  { category: "forYou", title: "category.forYou", count: 6 },
  { category: "topRated", title: "category.topRated", count: 5 },
  { category: "discounts", title: "category.discounts.title", count: 5 },
  { category: "news", title: "category.news", count: 10 },
];

/**
 * La liste ouverte commence en haut. Après le changement d'adresse : avant lui, le navigateur
 * retiendrait le haut de page pour l'accueil, et le retour ne rendrait plus la position quittée.
 */
function startAtTop(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  queueMicrotask(() => { document.documentElement.scrollTop = 0; });
}

/** L'accueil de la semaine : un aperçu de chaque catégorie, sans les promos terminées. */
export function Home({ week, weekStart, locale, t, selected, onOpen }: {
  week: WeekResponse; weekStart: string | null; locale: Locale; t: Translate; selected: number | null;
  onOpen(appid: number): void;
}) {
  const sections = SECTIONS
    .map((s) => ({ ...s, games: categoryGames(week, s.category).filter((g) => g.endedAt === null).slice(0, s.count) }))
    .filter((s) => s.games.length > 0);
  const to = (category: Category) => ({ name: "week" as const, weekStart, category, game: null });

  if (sections.length === 0) {
    return (
      <>
        <p>{t("home.allEnded")}</p>
        <Link to={to("forYou")} className="button button-quiet">{t("home.seeForYou")}</Link>
      </>
    );
  }
  return (
    <div className="home">
      {sections.map(({ category, title, games }) => {
        const tile = (index: number) => ({
          game: games[index]!, locale, t, onOpen, selected: games[index]!.appid === selected,
        });
        let list: ReactNode;
        if (category === "news") {
          list = <ul className="home-cards">{games.map((g, i) => <GameTile key={g.appid} {...tile(i)} />)}</ul>;
        } else {
          list = (
            <ul className={category === "forYou" ? "home-lead" : "rows"}>
              {games.map((g, i) => category === "forYou" && i === 0
                ? <GameTile key={g.appid} className="feature" {...tile(i)} />
                : <GameRow key={g.appid} {...tile(i)}
                    variant={category === "topRated" ? "rating" : category === "discounts" ? "discount" : "plain"}
                    position={category === "topRated" ? i + 1 : undefined} />)}
            </ul>
          );
        }
        const heading = `home-${category}`;
        return (
          <section key={category} className={`home-section home-section-${category}`} aria-labelledby={heading}>
            <header>
              <h2 id={heading}>{t(title)}</h2>
              <Link to={to(category)} aria-label={t("home.seeAllOf", { category: t(title) })} onClick={startAtTop}>
                {t("home.seeAll")}
              </Link>
            </header>
            {(category === "topRated" || category === "discounts") && rankedFromKept(week) &&
              <p className="muted">{t("category.fromKept")}</p>}
            {list}
          </section>
        );
      })}
    </div>
  );
}
