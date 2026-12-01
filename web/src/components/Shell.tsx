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

export function Shell({ route, t, offline, onSignOut, children }:
  { route: Route; t: Translate; offline: boolean; onSignOut(): void; children: ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-in">
          <Link className="brand" to={HOME}><Brand t={t} /></Link>
          <nav className="nav" aria-label={t("nav.label")}>
            {ITEMS.map((item) => (
              <Link key={item.label} to={item.to} aria-current={route.name === item.to.name ? "page" : undefined}>
                <span>{t(item.label)}</span>
              </Link>
            ))}
            {/* La déconnexion marche sans réseau : l'appareil est vidé d'abord. */}
            <button type="button" className="nav-out" onClick={onSignOut}><span>{t("settings.signOut")}</span></button>
          </nav>
        </div>
      </header>
      <main className="main">
        {offline && <div className="page page-banner"><p className="banner" role="status">{t("banner.offline")}</p></div>}
        {children}
      </main>
      <footer className="footer">{t("app.unaffiliated")}</footer>
    </div>
  );
}
