import type { ReactNode } from "react";
import type { MessageKey, Translate } from "../i18n/index.ts";
import type { Route } from "../router.ts";
import { Brand } from "./Brand.tsx";
import { Link } from "./Link.tsx";

const HOME: Route = { name: "week", weekStart: null, category: null, game: null };
const ITEMS: { to: Route; label: MessageKey }[] = [
  { to: HOME, label: "nav.week" },
  { to: { name: "history" }, label: "nav.history" },
  { to: { name: "settings" }, label: "nav.settings" },
];

/**
 * `route` à null : la barre ne porte que la marque (sans lien ni navigation).
 * `actions` : à droite de la barre (pays, langue, connexion). `visitor` : sans compte, la barre ne garde que « Semaine » et « Historique ».
 */
export function Shell({ route, t, offline, actions, visitor, children }:
  { route: Route | null; t: Translate; offline: boolean; actions?: ReactNode; visitor?: boolean; children: ReactNode }) {
  const items = visitor ? ITEMS.slice(0, 2) : ITEMS;
  return (
    <div className={route ? "shell" : "shell shell-guest"}>
      <header className="topbar">
        <div className="topbar-in">
          {route ? (
            <>
              <Link className="brand" to={HOME}><Brand t={t} /></Link>
              <nav className="nav" aria-label={t("nav.label")}>
                {items.map((item) => (
                  <Link key={item.label} to={item.to} aria-current={route.name === item.to.name ? "page" : undefined}>
                    <span>{t(item.label)}</span>
                  </Link>
                ))}
              </nav>
              {actions}
            </>
          ) : (
            <p className="brand"><Brand t={t} /></p>
          )}
        </div>
      </header>
      <main className="main">
        {offline && <div className="page page-banner"><p className="banner" role="status">{t("banner.offline")}</p></div>}
        {children}
      </main>
      <footer className="footer">
        <div className="footer-in">
          <div className="footer-left">
            <div className="footer-brand"><Brand t={t} /></div>
            <p className="footer-version">{t("app.version", { version: __APP_VERSION__ })}</p>
          </div>
          <div className="footer-right">
            <p>{t("app.unaffiliated")}</p>
            <p>{t("app.dataOrigin")}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
