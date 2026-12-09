import type { Translate } from "../i18n/index.ts";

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

export function ListSkeleton({ t }: { t: Translate }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{t("app.loading")}</span>
      <div aria-hidden="true"><Rows count={8} /></div>
    </div>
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
