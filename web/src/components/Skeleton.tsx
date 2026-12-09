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
