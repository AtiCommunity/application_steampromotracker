import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Locale, WeekResponse } from "../../../../server/src/api.ts";
import { GameRow } from "../../components/GameRow.tsx";
import { GameTile } from "../../components/GameTile.tsx";
import { Link } from "../../components/Link.tsx";
import { WISHLIST_EMPTY } from "../../data/categories.ts";
import type { Route } from "../../router.ts";
import type { MessageKey, Translate } from "../../i18n/index.ts";

/** Les sections de l'accueil ; le serveur en donne les premiers jeux, les réductions pour petits écrans sont dans la feuille de style. */
const SECTIONS: { category: keyof WeekResponse["leads"]; title: MessageKey }[] = [
  { category: "forYou", title: "category.forYou" },
  { category: "topRated", title: "category.topRated" },
  { category: "discounts", title: "category.discounts.title" },
  { category: "news", title: "category.news" },
  { category: "gifts", title: "category.gifts" },
  { category: "wishlist", title: "category.wishlist" },
  { category: "followed", title: "category.followed" },
];
/** Les rubriques du compte : sans jeu, la section reste, réduite à son explication. */
const PERSONAL = ["gifts", "wishlist", "followed"] as const;
/** Les rubriques ouvertes à un visiteur sans compte. */
const VISITOR_SECTIONS: readonly (keyof WeekResponse["leads"])[] = ["topRated", "discounts", "news"];
const isPersonal = (category: keyof WeekResponse["leads"]) => (PERSONAL as readonly string[]).includes(category);

/**
 * La liste ouverte commence en haut. Après le changement d'adresse : avant lui, le navigateur
 * retiendrait le haut de page pour l'accueil, et le retour ne rendrait plus la position quittée.
 */
function startAtTop(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  queueMicrotask(() => { document.documentElement.scrollTop = 0; });
}

/** Un chevron dessiné, centré dans son carré : un caractère de police ne l'est jamais tout à fait. */
const Chevron = ({ points }: { points: string }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>);

/**
 * Les nouveautés : une rangée qui défile (au doigt, à la molette, ou avec les flèches sur grand écran).
 * Les flèches sont masquées par la feuille de style sur téléphone ; le clavier atteint les cartes elles-mêmes.
 */
function NewsStrip({ t, children }: { t: Translate; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  // Un fondu sur chaque bord où des cartes sont coupées : on voit qu'il y en a d'autres de ce côté.
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = () => {
    const el = row.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((previous) => (previous.start === start && previous.end === end ? previous : { start, end }));
  };
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });
  const move = (direction: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: reduced ? "auto" : "smooth" });
  };
  return (
    <div className="home-strip">
      <ul className={`home-cards${edges.start ? " fade-start" : ""}${edges.end ? " fade-end" : ""}`} ref={row} onScroll={measure}>{children}</ul>
      <button type="button" className="strip-arrow strip-prev" aria-label={t("home.scrollPrev")} onClick={() => move(-1)}><Chevron points="15 6 9 12 15 18" /></button>
      <button type="button" className="strip-arrow strip-next" aria-label={t("home.scrollNext")} onClick={() => move(1)}><Chevron points="9 6 15 12 9 18" /></button>
    </div>
  );
}

/** L'accueil de la semaine : un aperçu de chaque catégorie, sans les promos terminées. */
export function Home({ week, weekStart, locale, t, selected, onOpen, visitor }: {
  week: WeekResponse; weekStart: string | null; locale: Locale; t: Translate; selected: number | null;
  onOpen(appid: number): void;
  /** Sans compte : seules les rubriques ouvertes, et « Tout voir » mène à la connexion Steam. */
  visitor?: { loginHref: string; onLogin(event: MouseEvent): void };
}) {
  const sections = SECTIONS
    .filter((s) => !visitor || VISITOR_SECTIONS.includes(s.category))
    .map((s) => ({ ...s, games: week.leads[s.category] }))
    .filter((s) => s.games.length > 0 || isPersonal(s.category));
  const nothing = sections.every((s) => s.games.length === 0);
  // « Tout voir » ouvre Tout, réglé comme la rubrique : un sous-ensemble (« Afficher ») ou un tri.
  const to = (category: keyof WeekResponse["leads"]): Route => {
    const base = { name: "week" as const, weekStart, category: "all" as const, game: null };
    if (category === "forYou") return { ...base, sort: "recommended" };
    if (category === "topRated") return { ...base, sort: "reviews", dir: "desc" };
    return { ...base, show: category };
  };

  if (nothing) {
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
        if (games.length === 0) {
          const message = category === "gifts" ? "category.noGifts" : category === "followed" ? "category.noFollowed"
            : WISHLIST_EMPTY[week.wishlistState];
          list = <p className="muted">{t(message)}</p>;
        } else if (category === "news") {
          list = <NewsStrip t={t}>{games.map((g, i) => <GameTile key={g.appid} {...tile(i)} />)}</NewsStrip>;
        } else {
          const row = (i: number) => (
            <GameRow key={games[i]!.appid} {...tile(i)}
              variant={category === "topRated" ? "rating" : category === "discounts" ? "discount" : "plain"}
              position={category === "topRated" ? i + 1 : undefined} />);
          // Les lignes défilent dans leur boîte (la page, elle, ne bouge pas) ; le grand jeu de « Pour vous » reste fixe.
          const scroll = (from: number) => (
            <div className="home-scroll-box">
              <ul className="rows home-scroll" tabIndex={0} aria-label={t(title)}>
                {games.slice(from).map((_, i) => row(from + i))}
              </ul>
            </div>);
          list = category === "forYou" ? (
            <div className="home-lead">
              <ul className="home-feature"><GameTile className="feature" {...tile(0)} /></ul>
              {scroll(1)}
            </div>
          ) : scroll(0);
        }
        const heading = `home-${category}`;
        return (
          <section key={category} className={`home-section home-section-${category}`} aria-labelledby={heading}>
            <header>
              <h2 id={heading}>{t(title)}</h2>
              {visitor ? (
                <a href={visitor.loginHref} onClick={visitor.onLogin}>{t("home.seeAllLogin")}</a>
              ) : (
                <Link to={to(category)} aria-label={t("home.seeAllOf", { category: t(title) })} onClick={startAtTop}>
                  {t("home.seeAll")}
                </Link>
              )}
            </header>
            {list}
          </section>
        );
      })}
    </div>
  );
}
