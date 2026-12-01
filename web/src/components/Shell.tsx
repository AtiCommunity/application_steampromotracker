import type { ReactNode } from "react";
import type { MessageKey, Translate } from "../i18n/index.ts";
import type { Route } from "../router.ts";
import { Link } from "./Link.tsx";

const ITEMS: { to: Route; label: MessageKey; icon: string }[] = [
  { to: { name: "week", weekStart: null, category: null, game: null }, label: "nav.week",
    icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { to: { name: "history" }, label: "nav.history", icon: "M12 4a8 8 0 1 0 8 8 8 8 0 0 0-8-8zM12 8v4l3 2" },
  { to: { name: "settings" }, label: "nav.settings",
    icon: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" },
];

export function Shell({ route, t, offline, children }:
  { route: Route; t: Translate; offline: boolean; children: ReactNode }) {
  return (
    <div className="shell">
      <nav className="nav" aria-label={t("nav.label")}>
        {ITEMS.map((item) => (
          <Link key={item.label} to={item.to} title={t(item.label)}
            aria-current={route.name === item.to.name ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={item.icon} /></svg>
            <span>{t(item.label)}</span>
          </Link>
        ))}
        <p className="nav-notice">{t("app.unaffiliated")}</p>
      </nav>
      <main className="main">
        {offline && <p className="banner" role="status">{t("banner.offline")}</p>}
        {children}
      </main>
    </div>
  );
}
