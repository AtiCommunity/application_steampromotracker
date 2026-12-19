import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Locale, WeekResponse } from "../../../../server/src/api.ts";
import { GameRow } from "../../components/GameRow.tsx";
import { GameTile } from "../../components/GameTile.tsx";
import { Link } from "../../components/Link.tsx";
import { WISHLIST_EMPTY } from "../../data/categories.ts";
import { isEnded, useListClock } from "../../data/clock.ts";
import type { Route } from "../../router.ts";
import type { MessageKey, Translate } from "../../i18n/index.ts";

/** Les sections de l'accueil ; le serveur en donne les premiers jeux, les réductions pour petits écrans sont dans la feuille de style. */
const SECTIONS: { category: keyof WeekResponse["leads"]; title: MessageKey }[] = [
  { category: "forYou", title: "category.forYou" },
  { category: "news", title: "category.news" },
  { category: "topRated", title: "category.topRated" },
  { category: "discounts", title: "category.discounts.title" },
  { category: "ending", title: "category.ending" },
  { category: "gifts", title: "category.gifts" },
  { category: "wishlist", title: "category.wishlist" },
  { category: "followed", title: "category.followed" },
];
/** Les rubriques du compte : sans jeu, la section reste, réduite à son explication (sauf la liste de souhaits, cachée : « À offrir » prend sa place). */
const PERSONAL = ["gifts", "wishlist", "followed"] as const;
/** Les rubriques ouvertes à un visiteur sans compte. */
const VISITOR_SECTIONS: readonly (keyof WeekResponse["leads"])[] = ["news", "topRated", "discounts", "ending"];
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


const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Une rubrique apparaît quand elle entre à l'écran (ses cartes montent alors en cascade, voir la feuille de style).
 * Sans IntersectionObserver ou avec « réduire les animations », elle est visible d'emblée.
 */
function useReveal() {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined" || reducedMotion());
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setSeen(true); observer.disconnect(); }
    }, { threshold: 0.1 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

/** Vitesse de défilement des nouveautés, en pixels par seconde : lente, pour rester discrète. */
const DRIFT_SPEED = 28;
/** Après un geste de la personne (doigt, molette, clavier, flèche), le défilement automatique reprend au bout de ce temps d'inactivité, en millisecondes. */
const DRIFT_IDLE = 8000;
/** Attente en bout de rangée avant de revenir au début, en millisecondes. */
const DRIFT_WAIT = 2500;

/**
 * Les nouveautés avancent doucement toutes seules. Elles s'arrêtent au survol, au toucher, au focus,
 * quand la rangée ou l'onglet n'est pas visible, et après chaque geste de la personne (reprise après un temps d'inactivité).
 */
function useDrift(row: React.RefObject<HTMLUListElement | null>, blocked: boolean) {
  /** Fiche d'un jeu ouverte : la rangée reste immobile, puis repart d'où elle était à la fermeture. */
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const [drifting, setDrifting] = useState(false);
  /** Le défilement automatique existe sur cet appareil (ni mouvement réduit, ni navigateur sans observateur). */
  const [available, setAvailable] = useState(false);
  /** Pause demandée avec le bouton : dure jusqu'à la reprise, contrairement à l'arrêt après un geste. */
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);
  const halt = useRef(() => {});
  const go = useRef(() => {});
  useEffect(() => {
    const el = row.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    let paused = false, visible = false, over = false, resumeAt = 0;
    let frame = 0, last = 0, carry = 0, waitUntil = 0, active = true;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(now - last, 100);
      last = now;
      if (now < resumeAt) { carry = 0; return; }
      if (!active && !heldRef.current) { active = true; setDrifting(true); }
      if (heldRef.current || blockedRef.current || paused || !visible || over || document.hidden) { carry = 0; return; }
      if (now < waitUntil) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (el.scrollLeft >= max - 1) { waitUntil = now + DRIFT_WAIT; el.scrollTo({ left: 0, behavior: "smooth" }); return; }
      carry += (DRIFT_SPEED * dt) / 1000;
      const step = Math.floor(carry);
      if (step >= 1) { carry -= step; el.scrollLeft += step; }
    };
    const stop = () => { resumeAt = performance.now() + DRIFT_IDLE; active = false; setDrifting(false); };
    halt.current = stop;
    go.current = () => { resumeAt = 0; active = true; setDrifting(true); };
    const hold = () => { paused = true; };
    const release = () => { paused = false; };
    const observer = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); });
    observer.observe(el);
    const parent = el.parentElement ?? el;
    const enter = () => { over = true; };
    const leave = () => { over = false; };
    parent.addEventListener("mouseenter", enter);
    parent.addEventListener("mouseleave", leave);
    el.addEventListener("touchstart", hold, { passive: true });
    el.addEventListener("touchend", release, { passive: true });
    el.addEventListener("focusin", hold);
    el.addEventListener("focusout", release);
    const gestures = ["wheel", "touchmove", "keydown", "pointerdown"];
    for (const type of gestures) el.addEventListener(type, stop, { passive: true });
    setAvailable(true);
    setDrifting(!heldRef.current);
    frame = requestAnimationFrame((now) => { last = now; frame = requestAnimationFrame(tick); });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      parent.removeEventListener("mouseenter", enter);
      parent.removeEventListener("mouseleave", leave);
      el.removeEventListener("touchstart", hold);
      el.removeEventListener("touchend", release);
      el.removeEventListener("focusin", hold);
      el.removeEventListener("focusout", release);
      for (const type of gestures) el.removeEventListener(type, stop);
    };
  }, [row]);
  const toggle = () => {
    heldRef.current = !heldRef.current;
    setHeld(heldRef.current);
    if (heldRef.current) setDrifting(false);
    else go.current();
  };
  return { drifting, available, held, toggle, halt: () => halt.current() };
}

/**
 * Les nouveautés : une rangée qui défile (au doigt, à la molette, ou avec les flèches sur grand écran).
 * Les flèches sont masquées par la feuille de style sur téléphone ; le clavier atteint les cartes elles-mêmes.
 */
function NewsStrip({ t, blocked, children }: { t: Translate; blocked: boolean; children: ReactNode }) {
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
  const { drifting, available, held, toggle, halt } = useDrift(row, blocked);
  const move = (direction: 1 | -1) => {
    halt();
    const el = row.current;
    if (!el) return;
    const reduced = reducedMotion();
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: reduced ? "auto" : "smooth" });
  };
  return (
    <div className="home-strip">
      {available && (
        <button type="button" className="strip-pause button button-quiet" onClick={toggle}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
            {held ? <path d="M7 5l12 7-12 7z" /> : <path d="M7 5h4v14H7zM13 5h4v14h-4z" />}
          </svg>
          {t(held ? "home.resumeDrift" : "home.pauseDrift")}
        </button>
      )}
      <ul className={`home-cards${drifting ? " is-drifting" : ""}${edges.start ? " fade-start" : ""}${edges.end ? " fade-end" : ""}`} ref={row} onScroll={measure}>{children}</ul>
      <button type="button" className="strip-arrow strip-prev" aria-label={t("home.scrollPrev")} onClick={() => move(-1)}><Chevron points="15 6 9 12 15 18" /></button>
      <button type="button" className="strip-arrow strip-next" aria-label={t("home.scrollNext")} onClick={() => move(1)}><Chevron points="9 6 15 12 9 18" /></button>
    </div>
  );
}

function Section({ category, heading, wide, children }: { category: string; heading: string; wide?: boolean; children: ReactNode }) {
  const { ref, seen } = useReveal();
  return (
    <section ref={ref} className={`home-section home-section-${category}${wide ? " home-section-wide" : ""} reveal${seen ? " is-in" : ""}`} aria-labelledby={heading}>
      {children}
    </section>
  );
}

/**
 * Les lignes d'une rubrique. Sur téléphone : repliées (6 lignes, la dernière estompée) avec « Afficher plus » qui déplie dans la page,
 * sans zone qui défile (le doigt défile toujours la page). Dès 700 px : la boîte défile (voir la feuille de style).
 */
const FOLD_MIN = 6;
function FoldedRows({ t, label, count, children }: { t: Translate; label: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const foldable = count > FOLD_MIN;
  return (
    <div className="home-scroll-box">
      <ul className={`rows home-scroll${foldable && !open ? " is-folded" : ""}`} tabIndex={0} aria-label={label}>{children}</ul>
      {foldable && (
        <button type="button" className="button button-quiet home-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? "home.showLess" : "home.showMore")}
        </button>
      )}
    </div>
  );
}

/** L'accueil de la semaine : un aperçu de chaque catégorie, sans les promos terminées. */
export function Home({ week, weekStart, locale, t, selected, onOpen, visitor }: {
  week: WeekResponse; weekStart: string | null; locale: Locale; t: Translate; selected: number | null;
  onOpen(appid: number): void;
  /** Sans compte : seules les rubriques ouvertes à tous ; « Tout voir » ouvre « Tout », sans ce qui demande un compte. */
  visitor?: boolean;
}) {
  // « Pour vous » : une promo qui se termine page ouverte disparaît, le jeu suivant devient le jeu phare.
  const now = useListClock(week.leads.forYou);
  const sections = SECTIONS
    .filter((s) => !visitor || VISITOR_SECTIONS.includes(s.category))
    .map((s) => ({ ...s, games: s.category === "forYou" ? week.leads.forYou.filter((g) => !isEnded(g, now)) : week.leads[s.category] }))
    .filter((s) => s.games.length > 0 || (isPersonal(s.category) && s.category !== "wishlist"));
  const nothing = sections.every((s) => s.games.length === 0);
  // « Tout voir » ouvre Tout, réglé comme la rubrique : un sous-ensemble (« Afficher ») ou un tri.
  const to = (category: keyof WeekResponse["leads"]): Route => {
    const base = { name: "week" as const, weekStart, category: "all" as const, game: null };
    // Chaque rubrique ouvre Tout avec le tri fixe le plus proche ; les listes du compte gardent leur page.
    if (category === "forYou") return { name: "week", weekStart, category: "forYou", game: null };
    if (category === "topRated") return { ...base, sort: "reviews", dir: "desc" };
    if (category === "discounts") return { ...base, sort: "discount", dir: "desc" };
    if (category === "news") return { ...base, sort: "added", dir: "desc" };
    if (category === "ending") return { ...base, sort: "remaining", dir: "asc" };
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
        } else if (category === "news" || category === "ending") {
          list = <NewsStrip t={t} blocked={selected !== null}>{games.map((g, i) => <GameTile key={g.appid} {...tile(i)} />)}</NewsStrip>;
        } else {
          const row = (i: number) => (
            <GameRow key={games[i]!.appid} {...tile(i)}
              variant={category === "topRated" ? "rating" : category === "discounts" ? "discount" : "plain"}
              position={category === "topRated" ? i + 1 : undefined} />);
          // Les lignes défilent dans leur boîte (la page, elle, ne bouge pas) ; le grand jeu de « Pour vous » reste fixe.
          const scroll = (from: number) => (
            <FoldedRows t={t} label={t(title)} count={games.length - from}>
              {games.slice(from).map((_, i) => row(from + i))}
            </FoldedRows>);
          list = category === "forYou" ? (
            <div className="home-lead">
              <ul className="home-feature"><GameTile className="feature" {...tile(0)} /></ul>
              {scroll(1)}
            </div>
          ) : scroll(0);
        }
        const heading = `home-${category}`;
        return (
          <Section key={category} category={category} heading={heading} wide={category === "gifts" && !sections.some((s) => s.category === "wishlist")}>
            <header>
              <h2 id={heading}>{t(title)}</h2>
              <Link to={to(category)} aria-label={t("home.seeAllOf", { category: t(title) })} onClick={startAtTop}>
                {t("home.seeAll")}
              </Link>
            </header>
            {list}
          </Section>
        );
      })}
    </div>
  );
}
