import type { Translate } from "../i18n/index.ts";
import type { Route } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import { CategoryTabs } from "./CategoryTabs.tsx";
import { TimelineSkeleton } from "./WeekTimeline.tsx";

/** Placeholders de premier chargement : même grille que l'accueil, sans texte ni donnée. */
const BLOCKS: { category: string; kind: "lead" | "strip" | "rows" }[] = [
  { category: "forYou", kind: "lead" },
  { category: "news", kind: "strip" },
  { category: "topRated", kind: "rows" },
  { category: "discounts", kind: "rows" },
];

function Rows({ count }: { count: number }) {
  return <ul className="skel-rows">{Array.from({ length: count }, (_, i) => <li key={i} className="skel skel-row" />)}</ul>;
}

export function HomeSkeleton({ t, visitor }: { t: Translate; visitor?: boolean }) {
  const blocks = visitor ? BLOCKS.slice(1) : BLOCKS;
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <div className="home" aria-hidden="true">
        {blocks.map(({ category, kind }) => (
          <section key={category} className={`home-section home-section-${category}`}>
            <header><span className="skel skel-title" /></header>
            {kind === "lead" && (
              <div className="home-lead">
                <div className="skel skel-feature" />
                <Rows count={4} />
              </div>
            )}
            {kind === "strip" && (
              <ul className="skel-strip">{Array.from({ length: 6 }, (_, i) => <li key={i} className="skel skel-card" />)}</ul>
            )}
            {kind === "rows" && <Rows count={4} />}
          </section>
        ))}
      </div>
    </div>
  );
}

/** « Tout » : le panneau de filtres à gauche (grand écran) ou la barre de recherche, puis la liste. */
export function ListSkeleton({ t }: { t: Translate }) {
  const side = !useMediaQuery("(max-width: 899.98px)");
  // Grand écran : la fiche du premier jeu s'affiche à droite de la liste.
  const preview = useMediaQuery("(min-width: 1100px)");
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <div className={side ? "filters-layout" : undefined} aria-hidden="true">
        {side && (
          <aside className="filters-aside">
            <span className="skel skel-input" />
            {[0, 1, 2].map((i) => <div key={i} className="skel skel-filter" />)}
          </aside>
        )}
        <div className="filters-main">
          {!side && <div className="skel skel-input" />}
          <div className="skel skel-alphabet" />
          <div className={preview ? "split" : undefined}>
            <div className="list-column">
              <Rows count={8} />
              <div className="skel skel-pagination" />
            </div>
            {preview && (
              <aside className="preview skel-preview">
                <div className="skel skel-gallery" />
                <span className="skel skel-title" />
                <div className="skel-chips">{[5, 4, 6].map((w) => <span key={w} className="skel" style={{ width: `${w}rem`, height: "1.75rem", borderRadius: "999px" }} />)}</div>
                <div className="skel skel-price" />
                <div className="skel skel-chart" />
              </aside>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** L'écran à montrer avant que ses données arrivent, choisi d'après l'adresse (rechargement compris). */
export function PageSkeleton({ route, t }: { route: Route; t: Translate }) {
  const wide = useMediaQuery("(min-width: 700px)");
  if (route.name === "settings") return <div className="page"><SettingsSkeleton t={t} /></div>;
  if (route.name === "history") return <div className="page"><h1>{t("nav.history")}</h1><TimelineSkeleton t={t} /></div>;
  const home = route.category === null;
  // Comme la vraie page : sur la semaine en cours, les onglets Accueil / Tout, en barre (grand écran) ou sous le titre.
  const tabs = route.weekStart ? null : <CategoryTabs weekStart={null} current={route.category} t={t} />;
  return (
    <>
      {wide && tabs && <div className="tabs-bar">{tabs}</div>}
      <div className="page">
        <header className="view-header"><h1>{route.weekStart ? <span className="skel skel-title skel-heading" /> : t("nav.week")}</h1></header>
        {!wide && tabs}
        {home ? <HomeSkeleton t={t} /> : <ListSkeleton t={t} />}
      </div>
    </>
  );
}

/** Réglages : le titre est connu, les groupes (titre + panneaux) sont à la forme de la page. */
export function SettingsSkeleton({ t }: { t: Translate }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <h1 aria-hidden="true">{t("nav.settings")}</h1>
      <div className="settings" aria-hidden="true">
        {[2, 1, 2, 1].map((panels, g) => (
          <section key={g} className="settings-group">
            <span className="skel skel-title" />
            {Array.from({ length: panels }, (_, i) => <div key={i} className="skel skel-panel" />)}
          </section>
        ))}
      </div>
    </div>
  );
}

/** Liste d'étiquettes en cours de lecture. */
export function ChipsSkeleton({ t }: { t: Translate }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <ul aria-hidden="true" className="skel-chips">{Array.from({ length: 10 }, (_, i) => <li key={i} className="skel" style={{ width: `${4 + (i * 7) % 5}rem` }} />)}</ul>
    </div>
  );
}
